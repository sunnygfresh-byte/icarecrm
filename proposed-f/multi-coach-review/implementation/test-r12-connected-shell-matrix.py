"""Actual staged shell/iframe layout matrix with synthetic read-only host.
Not authenticated, not a pixel-exact visual comparison, never reaches a live service.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
origin="https://icare-beta-v4-multi.pages.dev"
rows={"profile":[{"displayName":"Synthetic client","program":"Foundation","startDate":"2026-12-01"}],"contact":[{"phone":"5550100","goal":"Synthetic goal"}],"programs":[{"title":"Foundation"}],"workouts":[{"id":"synthetic-workout","title":"Synthetic workout"}],"calendar":[{"title":"Synthetic appointment","date":"2026-12-16","time":"10:00"}],"checkins":[],"messages":[],"nutritionLogs":[],"trainingLogs":[],"appointmentRequests":[],"measurements":[],"checkinReviews":[],"sharedNotes":[],"photoUploads":[],"documentUploads":[]}
import json
model={"clientId":"synthetic-client","displayName":"Synthetic client","program":"Foundation","startDate":"2026-12-01","permissions":{k:True for k in ["viewProfile","editContact","viewCalendar","requestAppointment","viewPrograms","viewWorkouts","logTraining","completeWorkout","recordMeasurements","viewProgress","uploadPhotos","viewPhotos","uploadDocuments","viewResources","completeOnboarding","submitCheckins","viewCheckins","viewNutrition","logNutrition","viewSharedNotes","submitNotes","exportOwn"]},"rows":rows,"canSend":True}
routes={"coach":{"home":"home","clients":"clients","training":"training","calendar":"calendar","messages":"messages","progress":"progress","forms":"forms","notes":"notes","backups":"backups"},"client":{"home":"home","clients":"profile","training":"train","calendar":"calendar","messages":"messages","progress":"progress","forms":"checkin","photos":"photos","nutrition":"nutrition"}}
csp=None
lines=(root/"_headers").read_text(encoding="utf8").splitlines()
for i,line in enumerate(lines[:-1]):
 if line=="/scoped-coach.html" and "Content-Security-Policy:" in lines[i+1]:
  csp=lines[i+1].split("Content-Security-Policy:",1)[1].strip()
assert csp and "connect-src 'none'" in csp
count=0
failures=[]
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
   portal=page.frame_locator("#portal")
   frame=portal.frame_locator("#stage iframe")
   inner=frame if role=="coach" else frame.frame_locator("#mod")
   for width in (1440,768,390):
    page.set_viewport_size({"width":width,"height":1000 if width>=768 else 844})
    for mode in ("light","dark"):
     portal.locator("#mode").select_option(mode)
     for route,expected in routes[role].items():
      count+=1
      try:
       portal.locator("#route").select_option(route)
       body=inner.locator("body")
       expect(body).to_have_attribute("data-scoped-route" if role=="coach" else "data-icare-module",expected)
       if role=="client":expect(body).to_have_attribute("data-icare-profile","synthetic-client")
       main=inner.locator("#main" if role=="coach" else "main")
       expect(main).to_be_visible()
       metrics=body.evaluate("b=>({viewport:b.ownerDocument.defaultView.innerWidth,overflow:b.ownerDocument.documentElement.scrollWidth>b.ownerDocument.defaultView.innerWidth+2})")
       outer=frame.locator("body").evaluate("b=>({viewport:b.ownerDocument.defaultView.innerWidth,overflow:b.ownerDocument.documentElement.scrollWidth>b.ownerDocument.defaultView.innerWidth+2})")
       top_over=page.evaluate("document.documentElement.scrollWidth>innerWidth+2")
       if role=="client":
        # Preserve the approved sidebar and gutters. The nested frame occupies
        # its parent content column, not the entire device screen.
        slot=frame.locator("#mod").evaluate("""e=>{const r=e.getBoundingClientRect(),p=e.parentElement,c=getComputedStyle(p),v=e.ownerDocument.defaultView.innerWidth;
         return {width:e.clientWidth,actual:r.width,left:r.left,right:r.right,parentContent:p.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight),viewport:v}}""")
        slot_ok=abs(metrics["viewport"]-slot["width"])<=2 and abs(slot["actual"]-slot["parentContent"])<=4 and slot["left"]>=-2 and slot["right"]<=slot["viewport"]+2
        # Guard against accidentally collapsing the whole content area.
        slot_ok=slot_ok and slot["width"]>=width-(360 if width>=1100 else 72)
       else:slot_ok=width-24<=metrics["viewport"]<=width
       if top_over or outer["overflow"] or not width-24<=outer["viewport"]<=width or metrics["overflow"] or not slot_ok:failures.append((engine,role,width,mode,route,"layout",metrics,outer,slot if role=="client" else None))
      except Exception as exc:
       failures.append((engine,role,width,mode,route,type(exc).__name__))
     print("MATRIX",engine,role,width,mode,"checked",len(routes[role]),flush=True)
   if errors:failures.append((engine,role,"uncaught browser errors",errors[:5]))
   page.close()
  browser.close()
for failure in failures:print("FAIL",failure,flush=True)
print("Connected synthetic shell matrix:",count,"route/theme/viewport checks;",len(failures),"failures",flush=True)
if failures:sys.exit(1)
