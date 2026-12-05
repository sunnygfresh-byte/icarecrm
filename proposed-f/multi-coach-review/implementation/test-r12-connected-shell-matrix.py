"""Actual staged shell/iframe layout matrix with synthetic read-only host.
Not authenticated, not a pixel-exact visual comparison, never reaches a live service.
"""
import sys,os,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from r12_layout_snapshot import ROUTES,WIDTHS,EXPECTED_CASES,check_route
root=Path(sys.argv[1])
origin="https://icare-beta-v4-multi.pages.dev"
rows={"profile":[{"displayName":"Synthetic client","program":"Foundation","startDate":"2026-12-01"}],"contact":[{"phone":"5550100","goal":"Synthetic goal"}],"programs":[{"title":"Foundation"}],"workouts":[{"id":"synthetic-workout","title":"Synthetic workout"}],"calendar":[{"title":"Synthetic appointment","date":"2026-12-16","time":"10:00"}],"checkins":[],"messages":[],"nutritionLogs":[],"trainingLogs":[],"appointmentRequests":[],"measurements":[],"checkinReviews":[],"sharedNotes":[],"photoUploads":[],"documentUploads":[]}
import json
model={"clientId":"synthetic-client","displayName":"Synthetic client","program":"Foundation","startDate":"2026-12-01","permissions":{k:True for k in ["viewProfile","editContact","viewCalendar","requestAppointment","viewPrograms","viewWorkouts","logTraining","completeWorkout","recordMeasurements","viewProgress","uploadPhotos","viewPhotos","uploadDocuments","viewResources","completeOnboarding","submitCheckins","viewCheckins","viewNutrition","logNutrition","viewSharedNotes","submitNotes","exportOwn"]},"rows":rows,"canSend":True}
# Synthetic records are supplied by this offline-only host, never by the production bundle.
from datetime import datetime,timezone,timedelta
from zoneinfo import ZoneInfo
now=datetime.now(timezone.utc)
day=now.astimezone(ZoneInfo('America/Toronto')).date().isoformat()
rows['profile'][0].update({'program':'Stronger 40+','startDate':(now.astimezone(ZoneInfo('America/Toronto')).date()-timedelta(days=49)).isoformat(),'durationWeeks':16,'pausedDays':0,'pauseStartDate':'','programTimezone':'America/Toronto'})
model.update({'program':rows['profile'][0]['program'],'startDate':rows['profile'][0]['startDate']})
roster=[{'clientId':'synthetic-client','coachUid':'synthetic-coach','active':True}]
assignments=[{'clientId':'synthetic-client','id':f'synthetic-occurrence-{i}','dueDate':day,'dueTime':'00:00'} for i in range(25)]
completions=[{'clientId':'synthetic-client','assignmentId':r['id'],'completedAt':now.isoformat()} for r in assignments[:19]]
model['analytics']={'clientId':'synthetic-client','coach':{'confirmed':True,'complete':True,'coachUid':'synthetic-coach','timezone':'America/Toronto','roster':roster,'assignments':assignments,'completions':completions},'program':{'confirmed':True,'complete':True,'milestones':[{'id':str(i),'completed':i<7} for i in range(16)]},'strength':{'confirmed':True,'complete':True,'exerciseId':'synthetic-squat','reps':5,'rows':[{'id':str(i),'exerciseId':'synthetic-squat','at':f'2026-11-{i+10:02}T12:00:00Z','weightKg':v,'unit':'kg','reps':5} for i,v in enumerate([50,55,53,60,60,64])]}}

a2=os.environ.get('ICARE_VISUAL_A2')=='1'
home_acceptance=a2 or os.environ.get('ICARE_FULL_HOME_ACCEPTANCE')=='1'
routes=ROUTES if os.environ.get('ICARE_VISUAL_ALL')=='1' else ({r:{'home':ROUTES[r]['home']} for r in ROUTES} if a2 else ROUTES)
widths=(1440,390) if a2 else WIDTHS
expected_cases=2*len(widths)*2*sum(len(r) for r in routes.values())
csp=None
lines=(root/"_headers").read_text(encoding="utf8").splitlines()
for i,line in enumerate(lines[:-1]):
 if line=="/scoped-coach.html" and "Content-Security-Policy:" in lines[i+1]:
  csp=lines[i+1].split("Content-Security-Policy:",1)[1].strip()
assert csp and "connect-src 'none'" in csp
count=0
failures=[]
gallery=Path(os.environ["ICARE_VISUAL_GALLERY_PATH"]).resolve() if os.environ.get("ICARE_VISUAL_GALLERY_PATH") else None
pairs=[]
if gallery:
 gallery.mkdir(parents=True,exist_ok=False)
 reference=(root.parent/"reference"/"comparison.html").read_bytes()
 design_hash=hashlib.sha256(reference).hexdigest()
 assert design_hash=="c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289"
def capture_pair(refpage,page,role,width,mode,route):
 height=1080 if width==1440 else 844
 refpage.set_viewport_size({"width":width+100,"height":height+350})
 refpage.locator("#device").select_option(f"{width},{height}")
 refpage.locator("#mode").select_option(mode)
 refpage.locator("#route").select_option(route)
 refpage.wait_for_function("""()=>{const f=document.querySelector('#stage iframe');const d=f?.contentDocument;return d?.readyState==='complete'&&d.body?.innerText.trim().length>0&&d.fonts.status==='loaded'}""",timeout=15000)
 # Allow the reference iframe onload route handler and initial layout to settle.
 refpage.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
 key=f"{role}-{width}-{mode}-{route}"
 before=gallery/(key+"-reference.png")
 after=gallery/(key+"-candidate.png")
 refpage.locator("#stage iframe").screenshot(path=str(before),animations="disabled",timeout=15000)
 page.frame_locator("#portal").locator("#stage iframe").screenshot(path=str(after),animations="disabled",timeout=15000)
 from PIL import Image, ImageChops, ImageEnhance
 with Image.open(before) as left, Image.open(after) as right:
  left,right=left.convert("RGB"),right.convert("RGB")
  if left.size==right.size:
   delta=ImageChops.difference(left,right)
   diff=gallery/(key+"-pixel-difference.png")
   ImageEnhance.Contrast(delta).enhance(2).save(diff)
   changed=sum(1 for px in delta.getdata() if px!=(0,0,0))*100/(left.width*left.height)
  else:
   diff=None;changed=None
 # Client-only A7 component evidence; the reference is never changed.
 if role=="client" and route=="home":
  import base64,re
  ref_frame=refpage.frame_locator("#stage iframe")
  outer_frame=page.frame_locator("#portal").frame_locator("#stage iframe")
  inner_frame=outer_frame.frame_locator("#mod")
  native_target=width==390 and mode=="dark"
  cand_frame=outer_frame if native_target else inner_frame
  if native_target:
   expect(outer_frame.locator("[data-r12-native-home].greeting")).to_be_visible()
   # The native surface is the real visible connected UI, not an image or reference fixture.
   page.frame_locator("#portal").locator("#stage iframe").screenshot(path=str(after),animations="disabled",timeout=15000)
   with Image.open(before) as left,Image.open(after) as right:
    left,right=left.convert("RGB"),right.convert("RGB")
    if left.size==right.size:
     delta=ImageChops.difference(left,right);ImageEnhance.Contrast(delta).enhance(2).save(diff)
     changed=sum(1 for px in delta.getdata() if px!=(0,0,0))*100/(left.width*left.height)

  components=[("hero",".hero.hybrid",".r12-connected-client-hero"),("strength",".grid .card:nth-child(1)",".r12-home-detail-grid section:nth-child(1)"),("priorities",".grid .card:nth-child(2)",".r12-home-detail-grid section:nth-child(2)"),("program",".grid .card:nth-child(3)",".r12-home-detail-grid section:nth-child(3)"),("messages",".grid .card:nth-child(4)",".r12-home-detail-grid section:nth-child(4)"),("metrics",".metrics",".r12-home-metrics")]
  if native_target: components=[(label,ls,rs.replace(" section:nth-child"," article:nth-child")) for label,ls,rs in components]
  def inspect(locator):
   return locator.evaluate("""e=>{const p=x=>{const c=getComputedStyle(x),r=x.getBoundingClientRect();return {fontFamily:c.fontFamily,fontSize:c.fontSize,fontWeight:c.fontWeight,lineHeight:c.lineHeight,letterSpacing:c.letterSpacing,color:c.color,backgroundColor:c.backgroundColor,backgroundImage:c.backgroundImage,borderRadius:c.borderRadius,borderColor:c.borderColor,padding:c.padding,margin:c.margin,boxShadow:c.boxShadow,gap:c.gap,width:r.width,height:r.height}};return {element:p(e),typography:[...e.querySelectorAll('h1,h2,h3,.eyebrow,.r12-hero-eyebrow,p,small,b,strong')].map(x=>({text:x.textContent.slice(0,120),...p(x)})),icons:[...e.querySelectorAll('h3 svg,.task svg,.r12-priorities svg,.stat-visual svg,.r12-metric-icon svg')].map(x=>({viewBox:x.getAttribute('viewBox'),geometry:[...x.querySelectorAll('path,circle,rect')].map(y=>[y.tagName,y.getAttribute('d'),y.getAttribute('cx'),y.getAttribute('cy'),y.getAttribute('r'),y.getAttribute('x'),y.getAttribute('y'),y.getAttribute('width'),y.getAttribute('height'),y.getAttribute('stroke-width')]),...p(x)}))}}""")
  # Capture initial greeting geometry before component screenshots scroll independent documents.
  ref_origin=refpage.locator("#stage iframe").bounding_box()
  cand_origin=page.frame_locator("#portal").locator("#stage iframe").bounding_box()
  rg=ref_frame.locator(".greeting").first.bounding_box()
  cg=cand_frame.locator(".r12-client-greeting").bounding_box()
  geometry={"reference":{"x":rg["x"]-ref_origin["x"],"y":rg["y"]-ref_origin["y"],"width":rg["width"]},"candidate":{"x":cg["x"]-cand_origin["x"],"y":cg["y"]-cand_origin["y"],"width":cg["width"]}}
  outer=page.frame_locator("#portal").frame_locator("#stage iframe").locator("#mod").evaluate("""e=>{const s=getComputedStyle(e);return {border:s.borderTopWidth,radius:s.borderRadius,shadow:s.boxShadow,background:s.backgroundColor}}""")
  records=[]
  for label,ls,rs in components:
   l,r=ref_frame.locator(ls).first,cand_frame.locator(rs).first
   expect(l).to_be_visible();expect(r).to_be_visible()
   files=[]
   for suffix,loc in [("reference",l),("candidate",r)]:
    fn=key+"-"+label+"-"+suffix+".png";loc.screenshot(path=str(gallery/fn),animations="disabled",timeout=15000);files.append(fn)
   records.append({"component":label,"images":files,"reference":inspect(l),"candidate":inspect(r)})
  def photo(locator):
   v=locator.evaluate("e=>getComputedStyle(e,'::before').backgroundImage")
   m=re.search(r'data:image/[^;]+;base64,([A-Za-z0-9+/=]+)',v)
   return hashlib.sha256(base64.b64decode(m[1])).hexdigest() if m else None
  lh=photo(ref_frame.locator(".hero.hybrid").first);rh=photo(cand_frame.locator(".r12-connected-client-hero").first)
  assert lh and lh==rh,"Client hero photograph differs from locked source"
  def crop(locator):
   return locator.evaluate("""e=>{const c=getComputedStyle(e,'::before'),b=e.getBoundingClientRect();return {viewport:innerWidth,width:b.width,height:b.height,left:parseFloat(c.left),right:parseFloat(c.right),top:parseFloat(c.top),bottom:parseFloat(c.bottom),size:c.backgroundSize,position:c.backgroundPosition,opacity:c.opacity,mask:c.maskImage,composite:c.maskComposite}}""")
  lc,rc=crop(ref_frame.locator(".hero.hybrid").first),crop(cand_frame.locator(".r12-connected-client-hero").first)
  if width==1440:
   assert abs(rc["left"])<=1 and abs(rc["right"]/rc["width"]-.63)<.015, f"Desktop image is not on the left: {rc}"
   assert rc["size"]==lc["size"] and rc["position"]==lc["position"] and rc["opacity"]==lc["opacity"] and rc["mask"]==lc["mask"] and rc["composite"]==lc["composite"], f"Desktop crop differs: {lc} {rc}"
  (gallery/(key+"-hero-position.json")).write_text(json.dumps({"reference":lc,"candidate":rc,"photoSHA256":lh,"desktopCropVerified":width==1440,"mobilePolicy":"A7 candidate visual baseline; only label changes"},indent=2),encoding="utf8")
  # A10: verify the new home-only dark-mobile canvas rule without altering any approved source.
  greeting=inner_frame.locator(".r12-client-greeting")
  state=greeting.evaluate("""e=>{const ancestors=[];for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);ancestors.push({tag:p.tagName,id:p.id,classes:p.className,border:s.borderTopWidth,padding:s.padding,background:s.backgroundColor,backgroundImage:s.backgroundImage,shadow:s.boxShadow,radius:s.borderRadius});}const hero=document.querySelector('.r12-connected-client-hero'),tile=document.querySelector('.r12-home-tile'),week=document.querySelector('.r12-home-week');const card=x=>{const s=getComputedStyle(x);return {border:parseFloat(s.borderTopWidth),radius:parseFloat(s.borderTopLeftRadius),background:s.backgroundColor,backgroundImage:s.backgroundImage};};const visible=x=>!!(x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&getComputedStyle(x).display!=='none');return {active:getComputedStyle(e).getPropertyValue('--r12-a10-open-canvas').trim()==='1',ancestors,avatarVisible:[...document.querySelectorAll('body *')].some(x=>x.children.length===0&&x.textContent.trim()==='SM'&&visible(x)),hero:card(hero),tile:card(tile),week:card(week)};}""")
  target=width==390 and mode=="dark"
  (gallery/(key+"-outer-canvas-audit.json")).write_text(json.dumps({"scope":"client home, dark mobile only","target":target,"computed":state,"outerFrame":outer,"greetingGeometry":geometry},indent=2),encoding="utf8")
  (gallery/(key+"-component-audit.json")).write_text(json.dumps({"photoSHA256":lh,"candidatePhotoSHA256":rh,"components":records,"nativeReferenceCss":native_target},indent=2),encoding="utf8")
  if native_target:
   nav=outer_frame.locator("body").evaluate("e=>e.ownerDocument.defaultView.__r12NativeNavAudit")
   (gallery/(key+"-navigation-audit.json")).write_text(json.dumps(nav,indent=2),encoding="utf8")
   assert nav and nav["before"]==nav["after"],"Navigation styling or geometry changed"
   assert outer_frame.locator("[data-r12-native-home]").count()>=4
  assert state["active"]==target,"A10 dark-mobile rule leaked or failed to activate"
  if target:
   assert not state["avatarVisible"],"Legacy SM avatar remains visible"
   assert outer["border"]=="0px" and outer["radius"]=="0px" and outer["shadow"]=="none" and outer["background"]=="rgba(0, 0, 0, 0)",f"Outer iframe still decorated: {outer}"
   for record in records:
    l,r=record["reference"]["element"],record["candidate"]["element"]
    assert abs(l["width"]-r["width"])<=4,f"Component width differs: {record['component']} {l['width']} {r['width']}"
    if record["component"] in ("hero","metrics"):
     assert abs(l["height"]-r["height"])<=16,f"Component height differs: {record['component']} {l['height']} {r['height']}"
   assert all(a["border"]=="0px" and a["padding"]=="0px" and a["shadow"]=="none" and a["radius"]=="0px" and a["background"]=="rgba(0, 0, 0, 0)" and a["backgroundImage"]=="none" for a in state["ancestors"]),f"Outer wrapper not transparent: {state['ancestors']}"
   assert all(state[k]["border"]>0 and state[k]["radius"]>0 for k in ("hero","tile","week")),"Independent card border/radius lost"
   assert abs(geometry["reference"]["x"]-geometry["candidate"]["x"])<=3 and abs(geometry["reference"]["width"]-geometry["candidate"]["width"])<=6,f"Greeting horizontal alignment differs: {geometry}"
   assert abs(geometry["reference"]["y"]-geometry["candidate"]["y"])<=12,f"Greeting vertical alignment differs: {geometry}"

 pairs.append({"pixelDifference":diff.name if diff else None,"rawChangedPixelPercent":round(changed,3) if changed is not None else None,"role":role,"width":width,"theme":mode,"route":route,"reference":before.name,"candidate":after.name,"referenceSHA256":hashlib.sha256(before.read_bytes()).hexdigest(),"candidateSHA256":hashlib.sha256(after.read_bytes()).hexdigest()})

with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch()
  for role in ("coach","client"):
   file="scoped-coach.html" if role=="coach" else "approved-client.html"
   shell=(root/file).read_bytes()
   top='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{border:0;width:100%;height:100dvh;display:block}</style><script>const model='+json.dumps(model)+';window.__icareScopedCoachRead=()=>structuredClone(model);window.__icareOwnProfile=()=>structuredClone(model);window.__icareScopedCoachReady=()=>{};window.__icareProfileReady=()=>{};window.__icareProfileLoading=()=>{};window.__icareScopedCoachStatus=()=>{};window.__icareClientStatus=()=>{};window.__icareScopedCoachCommunication=async()=>({read:true,send:false});window.__icareScopedCoachMediaPermissions=async()=>model.permissions;</script><iframe id="portal" src="/'+file+'"></iframe>'
   page=browser.new_page(viewport={"width":1440,"height":1000},service_workers="block")
   page.set_default_timeout(8000)
   errors=[]
   page.on("pageerror",lambda e:errors.append(str(e)[:180]))
   def serve(route):
    url=route.request.url
    if url==origin+"/__offline_matrix__":route.fulfill(status=200,content_type="text/html",body=top)
    elif url==origin+"/"+file:route.fulfill(status=200,content_type="text/html",headers={"Content-Security-Policy":csp},body=shell)
    else:route.abort()
   page.route("**/*",serve)
   page.goto(origin+"/__offline_matrix__")
   refpage=None
   if gallery and engine=="chromium":
    refpage=browser.new_page(viewport={"width":1540,"height":1430},service_workers="block")
    def serve_reference(r):
     if r.request.url==origin+"/__locked_reference__" and r.request.method=="GET":
      r.fulfill(status=200,content_type="text/html",body=reference)
     else:r.abort()
    refpage.route("**/*",serve_reference)
    refpage.goto(origin+"/__locked_reference__")
    refpage.locator("#role").select_option(role)
    refpage.locator("#actual").click()
   portal=page.frame_locator("#portal")
   frame=portal.frame_locator("#stage iframe")
   inner=frame if role=="coach" else frame.frame_locator("#mod")
   for width in widths:
    page.set_viewport_size({"width":width,"height":1080 if width>=768 else 844})
    for mode in ("light","dark"):
     portal.locator("#mode").select_option(mode)
     for route,expected in routes[role].items():
      count+=1
      try:
       check_route(page,"#portal",role,route,mode,width,"synthetic-client")
       if home_acceptance and route=='home':
        expect(inner.locator(".r12-home-detail-grid")).to_be_visible()
        if role=="coach":
         expect(inner.locator("#main .head")).to_be_visible()
         expect(inner.locator("#main .week button")).to_have_count(7)
         expect(inner.locator("#main .metrics button")).to_have_count(4)
         expect(inner.locator("#main .hero.hybrid")).to_be_visible()
         expect(inner.locator(".hybrid-ring svg text")).to_have_text("76%")
         expect(inner.locator("[data-r12-program-label]")).to_have_text("Stronger 40+ · Week 8 of 16")
         expect(inner.locator(".r12-strength-line")).to_be_visible()
        else:
         expect(inner.locator(".r12-home-week span")).to_have_count(7)
         expect(inner.locator(".r12-home-metrics button")).to_have_count(4)
         expect(inner.locator(".r12-confirmed-records button")).to_have_count(6)
         expect(inner.locator(".r12-connected-client-hero")).to_be_visible()
         expect(inner.locator(".r12-home-status svg text").first).to_have_text("44%")
         expect(inner.locator("[data-r12-program-label]")).to_have_text("Stronger 40+ · Week 8 of 16")
         expect(inner.locator(".r12-strength-line")).to_be_visible()
       if refpage is not None and width in (1440,390):capture_pair(refpage,page,role,width,mode,route)
       if home_acceptance and route=="home":
        # Exercise real staged renderer refresh from changed authorized synthetic host projection.
        # This is deliberately not represented as a live Firebase test.
        label=inner.locator("[data-r12-program-label]")
        body=inner.locator("body")
        refresh="e=>e.ownerDocument.defaultView."+("__icareScopedRefresh()" if role=="coach" else "__icareRefresh()")
        original=page.evaluate("()=>structuredClone(model.rows.profile[0])")
        try:
         page.evaluate("()=>{Object.assign(model.rows.profile[0],{program:'Reassigned program',durationWeeks:20,pausedDays:7});model.program='Reassigned program'}")
         body.evaluate(refresh)
         expect(label).to_have_text("Reassigned program · Week 7 of 20")
         page.evaluate("()=>{model.rows.profile[0].pausedDays=0}")
         body.evaluate(refresh)
         expect(label).to_have_text("Reassigned program · Week 8 of 20")
         if role=="client" and width==390:expect(frame.locator("[data-r12-native-home] [data-r12-program-label]")).to_have_text("Reassigned program · Week 8 of 20")
         if gallery and engine=="chromium":
          (gallery/(f"{role}-{width}-{mode}-program-update.json")).write_text(json.dumps({"scope":"synthetic host refresh, not live Firebase","initial":"Stronger 40+ · Week 8 of 16","reassigned":"Reassigned program · Week 7 of 20","scheduleChanged":"Reassigned program · Week 8 of 20","passed":True},indent=2),encoding="utf8")
        finally:
         page.evaluate("(p)=>{model.rows.profile[0]=p;model.program=p.program}",original)
         body.evaluate(refresh)
        expect(label).to_have_text("Stronger 40+ · Week 8 of 16")
      except Exception as exc:
       failures.append((engine,role,width,mode,route,type(exc).__name__,str(exc)[:350]))
     print("MATRIX",engine,role,width,mode,"checked",len(routes[role]),flush=True)
   if errors:failures.append((engine,role,"uncaught browser errors",errors[:5]))
   if refpage is not None:refpage.close()
   page.close()
  browser.close()
for failure in failures:print("FAIL",failure,flush=True)
print("Connected synthetic shell matrix:",count,"route/theme/viewport checks;",len(failures),"failures",flush=True)
if gallery:
 expected={(r,w,m,k) for r in routes for w in (1440,390) for m in ("light","dark") for k in routes[r]}
 actual={(x["role"],x["width"],x["theme"],x["route"]) for x in pairs}
 complete=actual==expected and len(pairs)==len(expected)
 manifest={"scope":"synthetic offline comparison only; independent authenticated parity not verified","sourceCommit":os.environ.get("GITHUB_SHA"),"designSHA256":design_hash,"candidateStaticSHA256":{n:hashlib.sha256((root/n).read_bytes()).hexdigest() for n in ("scoped-coach.html","approved-client.html","coach.js","client.js")},"complete":complete,"pairs":pairs,"visualParity":"PENDING INDEPENDENT REVIEW","releaseEligible":False}
 (gallery/"gallery.json").write_text(json.dumps(manifest,indent=2),encoding="utf8")
 # The gallery displays synthetic images only. It does not certify pixel parity.
 html=['<!doctype html><meta charset="utf-8"><title>R12 comparison review</title><style>body{font:16px system-ui;margin:24px}section{margin:24px 0;border-top:1px solid #bbb;padding:16px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pair img{width:100%;height:auto}figure{margin:0}figcaption{margin:8px 0}</style><h1>Revision 12 synthetic visual review</h1><p>Reference and connected candidate use different fictional records. Dashboard analytics use isolated synthetic input through the same rendering logic; live data integration and independent parity remain pending.</p>']
 for x in pairs:
  html.append('<section><h2>'+x["role"]+' / '+x["route"]+' / '+str(x["width"])+' / '+x["theme"]+'</h2><div class="pair"><figure><figcaption>Locked reference</figcaption><img loading="lazy" src="'+x["reference"]+'"></figure><figure><figcaption>Connected synthetic candidate</figcaption><img loading="lazy" src="'+x["candidate"]+'"></figure></div></section>')
 (gallery/"index.html").write_text("".join(html),encoding="utf8")
 print("Synthetic visual gallery:",len(pairs),"of",len(expected),"comparison pairs; independent parity remains pending.",flush=True)
 if not complete:failures.append(("visual gallery","incomplete",len(pairs),len(expected)))
if failures or count!=expected_cases:sys.exit(1)
