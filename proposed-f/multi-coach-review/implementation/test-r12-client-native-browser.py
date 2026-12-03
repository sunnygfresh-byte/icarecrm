"""Actual connected Client module dispatch, synthetic same-origin host only.
All writes are intercepted in memory. No provider requests or real accounts.
"""
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
legacy=json.loads(re.search(r'<script id="legacy" type="application/json">([\s\S]*?)</script>',(root/"approved-client.html").read_text(encoding="utf8"))[1])
origin="https://icare-beta-v4-multi.pages.dev"
permissions={k:True for k in ["viewProfile","editContact","viewCalendar","requestAppointment","viewPrograms","viewWorkouts","logTraining","completeWorkout","recordMeasurements","viewProgress","uploadPhotos","viewPhotos","uploadDocuments","viewResources","completeOnboarding","submitCheckins","viewCheckins","viewNutrition","logNutrition","viewSharedNotes","submitNotes","exportOwn"]}
model={"clientId":"synthetic-client","displayName":"Synthetic client","program":"Foundation","startDate":"2026-12-01","permissions":permissions,"canSend":True,"rows":{"contact":[{"phone":"5550100","goal":"Foundation"}],"programs":[{"title":"Foundation"}],"workouts":[{"id":"synthetic-workout","title":"Workout"}],"calendar":[],"appointmentRequests":[],"trainingLogs":[],"measurements":[],"checkins":[],"checkinReviews":[],"sharedNotes":[],"messages":[],"nutritionLogs":[]}}
top='<!doctype html><script>window.model='+json.dumps(model)+';window.writes=[];window.messages=[];window.__icareOwnProfile=()=>structuredClone(model);window.__icareProfileReady=()=>{};window.__icareClientStatus=(_,text)=>messages.push(text);window.__icareClientSubmit=async(_,kind,input)=>{writes.push({kind,input:structuredClone(input)})};</script><iframe id="shell" src="/shell"></iframe>'
shell='<!doctype html><iframe id="app" src="/app"></iframe>'
app='<!doctype html><script>window.__icareModuleRoute="clients";window.route=id=>{window.__icareModuleRoute=id;document.getElementById("module").contentWindow.__icareRefresh()}</script><iframe id="module" src="/module"></iframe>'
# Extract the connected script itself from the staged approved markup. Keep all
# validation, permission guards, data conversion and capture handlers intact.
def connected(code):
 start=code.rfind("(function(){\n if(window===parent||parent.parent.location.origin")
 assert start>=0
 return code[start:code.index("</script>",start)]
stub="""<!doctype html><main id="main"></main><script>
var pages={},data={},role,page;
const main=document.getElementById('main');
const heading=(title,subtitle)=>'<h1>'+title+'</h1><p>'+subtitle+'</p>';
const card=(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>';
function render(){main.innerHTML=pages[page]();}
</script><script>"""
cases=[
 ("clients","editContact",{"phone":"5550101","goal":"Synthetic goal"},{"phone":"5550101","goal":"Synthetic goal"}),
 ("calendar","requestAppointment",{"preferredDate":"2026-12-16","details":"Synthetic request"},{"preferredDate":"2026-12-16","details":"Synthetic request"}),
 ("training","logTraining",{"workoutId":"synthetic-workout","reps":"8","weightKg":"25","rpe":"7"},{"workoutId":"synthetic-workout","reps":8,"weightKg":25,"rpe":7}),
 ("progress","recordWeight",{"weightKg":"75"},{"weightKg":75}),
 ("forms","submitCheckin",{"energy":"7","reflection":"Synthetic check-in","pain":""},{"energy":7,"reflection":"Synthetic check-in","pain":""}),
 ("forms","submitNote",{"text":"Synthetic note"},{"text":"Synthetic note"}),
 ("messages","send",{"text":"Synthetic message"},{"text":"Synthetic message"}),
 ("nutrition","logNutrition",{"meal":"Breakfast","description":"Synthetic breakfast"},{"meal":"Breakfast","description":"Synthetic breakfast"})
]
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch()
  for variant in ("clientJourney","clientMonthJourney"):
   page=browser.new_page(**p.devices["iPhone 13"])
   pages={"/top":top,"/shell":shell,"/app":app,"/module":stub+connected(legacy[variant])+"</script>"}
   page.route("**/*",lambda r:r.fulfill(status=200,content_type="text/html",body=pages[r.request.url.removeprefix(origin)]) if r.request.url.removeprefix(origin) in pages else r.abort())
   page.goto(origin+"/top")
   ap=page.frame_locator("#shell").frame_locator("#app")
   mod=ap.frame_locator("#module")
   expect(mod.locator("body")).to_have_attribute("data-icare-profile","synthetic-client")
   def route(name):ap.locator("#module").evaluate("(e,name)=>e.ownerDocument.defaultView.route(name)",name)
   for location,kind,fields,wanted in cases:
    route(location)
    form=mod.locator('form[data-icare-submit="'+kind+'"]')
    expect(form).to_be_visible()
    form.evaluate("(f,fields)=>{for(const [key,value] of Object.entries(fields)){if(!f.elements[key])throw Error('Missing '+key);const controls=Array.from(f.elements).filter(e=>e.name===key);if(controls.some(e=>e.type==='checkbox'||e.type==='radio')){for(const e of controls)e.checked=Boolean(value)&&e.value===value;}else controls[0].value=value;}f.requestSubmit()}",fields)
    page.wait_for_function("(kind)=>writes.at(-1)?.kind===kind",arg=kind)
    actual=page.evaluate("writes.at(-1).input")
    for key,value in wanted.items():assert actual.get(key)==value,(engine,variant,kind,key,actual)
    expect(form.locator('button').first).to_be_enabled()
   # The native optional concern control must also preserve a selected value.
   route("forms")
   checkin=mod.locator('form[data-icare-submit="submitCheckin"]')
   selected=checkin.evaluate("""f=>{
    f.elements.energy.value='8';f.elements.reflection.value='Synthetic second check-in';
    const controls=Array.from(f.querySelectorAll('[name="pain"]')).filter(e=>!e.disabled);
    if(!controls.length)throw Error('Missing native pain controls');
    const choices=controls.filter(e=>e.type==='checkbox'||e.type==='radio');
    let expected;
    if(choices.length){
      for(const c of choices)c.checked=false;
      choices[0].checked=true;
      const second=choices.find((c,i)=>i>0&&c.type==='checkbox'&&choices[0].type==='checkbox');
      if(second)second.checked=true;
      expected=choices.filter(c=>c.checked).map(c=>c.value).join(', ');
    }else{
      const c=controls[0];
      if(c.tagName==='SELECT'){const option=Array.from(c.options).find(o=>!o.disabled&&o.value);if(!option)throw Error('No native concern option');c.value=option.value;}
      else c.value='Synthetic concern';
      expected=c.value;
    }
    if(!expected)throw Error('Native concern selection did not produce a value');
    f.requestSubmit();return expected;
   }""")
   page.wait_for_function("(n)=>writes.length===n",arg=len(cases)+1)
   actual=page.evaluate("writes.at(-1).input")
   assert actual=={"energy":8,"reflection":"Synthetic second check-in","pain":selected},(engine,variant,actual,selected)
   # Check denied operations aren't rendered once permissions are revoked.
   for location,kind,permission in [("clients","editContact","editContact"),("calendar","requestAppointment","requestAppointment"),("training","logTraining","logTraining"),("progress","recordWeight","recordMeasurements"),("forms","submitCheckin","submitCheckins"),("forms","submitNote","submitNotes"),("nutrition","logNutrition","logNutrition")]:
    page.evaluate("(key)=>{model.permissions[key]=false}",permission)
    route(location)
    expect(mod.locator('form[data-icare-submit="'+kind+'"]')).to_have_count(0)
   page.evaluate("()=>{model.canSend=false}")
   route("messages")
   expect(mod.locator('form[data-icare-submit=send]')).to_have_count(0)
   assert page.evaluate("writes.length")==len(cases)+1
   print("PASS:",engine,variant,"8 client operations and 8 permission denial surfaces",flush=True)
   page.close()
  browser.close()
