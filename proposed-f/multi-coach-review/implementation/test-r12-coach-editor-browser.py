"""Exercise the actual staged Coach editor IIFE inside a synthetic same-origin nested browser shell.
This tests native form construction/dispatch, not live Firebase or complete visual parity.
"""
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
html=(root/"scoped-coach.html").read_text(encoding="utf8")
code=json.loads(re.search(r'<script id="coach-app" type="application/json">([\s\S]*?)</script>',html)[1])
start=code.rfind("(()=>{\n if(parent===window||parent.location.origin")
assert start>=0
end=code.index("</script>",start)
app=code[start:end]
assert "editorTargets.get(form)!==data.clientId" in app
origin="https://icare-beta-v4-multi.pages.dev"
outer="""<!doctype html><script>
window.model={clientId:'synthetic-a',rows:{profile:[{displayName:'Synthetic A',program:'Foundation',startDate:'2026-12-01'}],contact:[{phone:'5550100',goal:'Strength'}],programs:[],workouts:[],calendar:[],trainingLogs:[],appointmentRequests:[],messages:[],measurements:[],checkins:[],checkinReviews:[],sharedNotes:[],nutritionLogs:[],photoUploads:[],documentUploads:[]}};
window.writes=[];window.statusText='';window.statusEvents=[];window.holdSave=false;window.finishSave=null;window.completedWrites=0;
window.__icareScopedCoachRead=()=>model?structuredClone(model):null;
window.__icareScopedCoachReady=()=>{};
window.__icareScopedCoachStatus=(_,s)=>{statusText=s;statusEvents.push(s);};
window.__icareScopedCoachCommunication=async()=>({read:true,send:false});
window.__icareScopedCoachWrite=async(_,cid,kind,input)=>{
 writes.push({cid,kind,input:structuredClone(input)});
 if(window.holdSave)await new Promise(r=>window.finishSave=r);
 const groups={createProgram:'programs',createWorkout:'workouts',createAppointment:'calendar',updateProgram:'programs',updateWorkout:'workouts',updateAppointment:'calendar'};
 if(groups[kind]){
 const rows=model.rows[groups[kind]];
 if(kind.startsWith('create'))rows.push({...input,id:'record-'+writes.length,editorOrigin:'r12-coach-editor',revision:1});
 else{const row=rows.find(x=>x.id===input.id);Object.assign(row,input,{revision:row.revision+1});}
 }else if(kind==='editProfile'){model.rows.profile=[{displayName:input.displayName,program:input.program,startDate:input.startDate}];}
 else if(kind==='editContact'){model.rows.contact=[input];}
 completedWrites++;
};
</script><iframe id="shell" src="/synthetic-shell"></iframe>"""
shell="""<!doctype html><select id="route"><option value="clients">clients</option><option value="home">home</option><option value="training">training</option><option value="calendar">calendar</option><option value="backups">backups</option><option value="messages">messages</option><option value="progress">progress</option><option value="forms">forms</option><option value="notes">notes</option></select><iframe id="inner" src="/synthetic-inner"></iframe><script>document.getElementById('route').onchange=e=>document.getElementById('inner').contentWindow.route(e.target.value)</script>"""
inner="""<!doctype html><main id="main"></main><dialog id="detail"><h2 id="dt"></h2><div id="db"></div></dialog><script>
var selected='clients',route,home;const nav=[];const navs=()=>{};
function openDetail(title,text){document.getElementById('dt').textContent=title;document.getElementById('db').innerHTML=text;document.getElementById('detail').showModal();}
</script><script>"""+app+"</script>"
with sync_playwright() as p:
 browser=p.chromium.launch()
 page=browser.new_page(viewport={"width":1440,"height":1000})
 pages={"/synthetic-outer":outer,"/synthetic-shell":shell,"/synthetic-inner":inner}
 def serve(r):
  key=r.request.url.removeprefix(origin)
  if key in pages:r.fulfill(status=200,content_type="text/html",body=pages[key])
  else:r.abort()
 page.route("**/*",serve)
 page.goto(origin+"/synthetic-outer")
 sf=page.frame_locator("#shell");f=sf.frame_locator("#inner")
 def route_to(name):sf.locator("#route").select_option(name)
 def submit(form):form.evaluate("(f)=>f.requestSubmit()")
 def count():return page.evaluate("writes.length")
 route_to("home")
 expect(f.locator("body")).to_have_attribute("data-scoped-client","synthetic-a")
 expect(f.locator(".greeting h1")).to_have_text(re.compile(r"^Good (morning|afternoon|evening), Coach!$"))
 expect(f.locator("body")).to_have_attribute("data-scoped-route","home")
 expect(f.locator(".hero.hybrid")).to_be_visible()
 expect(f.locator(".metrics > button")).to_have_count(4)
 page.evaluate("window.savedModel=model;model=null")
 f.locator("body").evaluate("e=>e.ownerDocument.defaultView.__icareScopedRefresh()")
 expect(f.locator("body")).not_to_have_attribute("data-scoped-client","synthetic-a")
 assert f.locator("body").get_attribute("data-scoped-client") is None
 expect(f.locator(".greeting")).to_have_count(0)
 page.evaluate("model=savedModel")
 f.locator("body").evaluate("e=>e.ownerDocument.defaultView.__icareScopedRefresh()")
 expect(f.locator("body")).to_have_attribute("data-scoped-client","synthetic-a")
 for kind,route in (("program","training"),("workout","training"),("appointment","calendar")):
  route_to(route)
  f.get_by_role("button",name="Add "+kind,exact=True).click()
  form=f.locator("#editorForm");expect(form).to_be_visible()
  title="Synthetic "+kind
  form.locator('[name="title"]').fill(title)
  if kind=="appointment":
   form.locator('[name="date"]').fill("2026-12-16");form.locator('[name="time"]').fill("10:00")
  before=count();submit(form);page.wait_for_function("(n)=>writes.length===n+1",arg=before)
  expect(f.locator("#detail")).not_to_be_visible()
  f.get_by_role("button",name="Edit "+title,exact=True).click()
  expect(form.locator('[name="revision"]')).to_have_value("1")
  form.locator('[name="title"]').fill(title+" revised")
  before=count();submit(form);page.wait_for_function("(n)=>writes.length===n+1",arg=before)
  expect(f.locator("#detail")).not_to_be_visible()
  assert page.evaluate("writes.at(-1).input.revision") == 1
 route_to("clients")
 f.get_by_role("button",name="Edit client profile",exact=True).click()
 form=f.locator("#editorForm");expect(form.locator('[name="expectedDisplayName"]')).to_have_value("Synthetic A")
 form.locator('[name="displayName"]').fill("Synthetic revised")
 before=count();submit(form);page.wait_for_function("(n)=>writes.length===n+1",arg=before)
 expect(f.locator("#detail")).not_to_be_visible()
 f.get_by_role("button",name="Edit contact details",exact=True).click()
 form.locator('[name="phone"]').fill("5550101")
 before=count();submit(form);page.wait_for_function("(n)=>writes.length===n+1",arg=before)
 expect(f.locator("#detail")).not_to_be_visible()
 # Keep a previously opened form mounted, then change the selected client.
 # Its submission must never be forwarded to the new target.
 route_to("training")
 f.get_by_role("button",name="Add workout",exact=True).click()
 form.locator('[name="title"]').fill("Stale editor")
 before=count();page.evaluate("model.clientId='synthetic-b'")
 submit(form)
 assert count()==before
 # Ordinary weight form must not dispatch to a different client.
 f.locator("#detail").evaluate("e=>e.close()")
 page.evaluate("model.clientId='synthetic-a'")
 route_to("progress")
 weight=f.locator('form[data-scoped-action="recordWeight"]')
 weight.locator('[name="weightKg"]').fill("75")
 before=count()
 page.evaluate("model.clientId='synthetic-b'")
 submit(weight)
 assert count()==before
 # While a valid save is in flight, switching clients must clear the old
 # rendered form and records, and the old completion must not report success.
 page.evaluate("model.clientId='synthetic-a';holdSave=true;statusText='';statusEvents=[]")
 route_to("progress")
 weight.locator('[name="weightKg"]').fill("76")
 submit(weight)
 page.wait_for_function("typeof finishSave==='function'")
 page.evaluate("model.clientId='synthetic-b';model.rows.measurements=[]")
 f.locator("body").evaluate("e=>e.ownerDocument.defaultView.__icareScopedRefresh()")
 expect(f.locator("body")).to_have_attribute("data-scoped-client","synthetic-b")
 expect(f.locator("#main")).to_contain_text("synthetic-b")
 expect(f.locator("#main")).not_to_contain_text("synthetic-a")
 page.evaluate("finishSave();holdSave=false")
 page.wait_for_function("()=>completedWrites===writes.length&&writes.at(-1)?.cid==='synthetic-a'")
 # Flush the async handler and rendering before checking stale completion suppression.
 page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
 assert "Native coach save confirmed" not in page.evaluate("statusEvents")
 expect(f.locator("body")).to_have_attribute("data-scoped-client","synthetic-b")
 expect(f.locator("#main")).not_to_contain_text("synthetic-a")
 page.close();browser.close()
print("PASS: staged native Coach program/workout/appointment create/edit, profile/contact dispatch and stale target denial (mock host).")
