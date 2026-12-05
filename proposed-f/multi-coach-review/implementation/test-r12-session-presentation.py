"""Offline source and actual staged-shell regression, no live credentials."""
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
for role in ("coach","client"):
 source=(root/(role+".js")).read_text(encoding="utf8")
 assert 'persistence: [BrowserSessionPersistence, inMemoryPersistence]' in source
 assert 'persistence: [IndexedDBLocalPersistence, BrowserSessionPersistence, inMemoryPersistence]' not in source
for role,file in (("coach","scoped-coach.html"),("client","approved-client.html")):
 shell=(root/file).read_text(encoding="utf8")
 assert 'id="r12-connected-presentation"' in shell
 assert 'body>p.notice{display:none!important}' in shell
 if role=="coach":
  app=json.loads(re.search(r'<script id="coach-app" type="application/json">([\s\S]*?)</script>',shell)[1])
  assert "Stronger clients. Stronger journeys." in app
  assert "classList.toggle('momentum-home',id==='home')" in app
 else:
  app=json.loads(re.search(r'<script id="app" type="application/json">([\s\S]*?)</script>',shell)[1])
  # Require the actual connected route to restore selection and home state before
  # navigation refresh and shared mobile rendering. No dependency on obsolete
  # byte-for-byte shorthand; the full browser matrix independently tests routes.
  home_route=re.search(r"const result=nativeRoute\(id==='home'\?'clients':id\);if\(id==='home'\)\{([\s\S]*?)\}return result;",app)
  assert home_route, "Client home dispatch missing"
  body=home_route[1]
  steps=["selected='home'","classList.add('momentum-home')","classList.remove('momentum-module')","navs()","r12MountNativeClientHome()"]
  offsets=[body.index(step) for step in steps]
  assert offsets==sorted(offsets), "Client home selection/state/navigation order changed"
  assert "function r12MountNativeClientHome()" in app
  assert "frame.isConnected&&mq.matches&&document.body.classList.contains('momentum-home')" in app
  assert "frame.isConnected&&mq.matches&&document.body.classList.contains('dark')" not in app
  legacy=json.loads(re.search(r'<script id="legacy" type="application/json">([\s\S]*?)</script>',shell)[1])
  for key in ("clientJourney","clientMonthJourney"):
   assert "Small steps. A stronger you." in legacy[key]
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch()
  ctx=browser.new_context(viewport={"width":390,"height":844})
  page=ctx.new_page()
  page.route("**/*",lambda r:r.fulfill(status=200,content_type="text/html",body="<main>Storage fixture only</main>"))
  page.goto("https://fixture.example.test/")
  # Session storage support test only: not Firebase authentication.
  page.evaluate("sessionStorage.setItem('r12-test','synthetic')")
  page.reload()
  assert page.evaluate("sessionStorage.getItem('r12-test')")=="synthetic"
  page.evaluate("sessionStorage.removeItem('r12-test')")
  page.reload()
  assert page.evaluate("sessionStorage.getItem('r12-test')") is None
  ctx.close();browser.close()
  print("PASS: "+engine+" same-tab storage reload and clear fixture; real Firebase reload remains pending.",flush=True)
