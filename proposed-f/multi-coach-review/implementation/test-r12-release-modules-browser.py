"""Exercise new staged modules in real Chromium and WebKit with a synthetic host."""
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1]);src=Path(__file__).parent
coach=json.loads(re.search(r'<script id="coach-app" type="application/json">([\s\S]*?)</script>',(root/"scoped-coach.html").read_text(encoding="utf8"))[1])
legacy=json.loads(re.search(r'<script id="legacy" type="application/json">([\s\S]*?)</script>',(root/"approved-client.html").read_text(encoding="utf8"))[1])
ui=(src/"r12-media-admin-ui.js").read_text(encoding="utf8")
home=(src/"r12-client-home.js").read_text(encoding="utf8").strip()
media=(src/"r12-client-media-page.js").read_text(encoding="utf8").strip()
assert ui.strip() in coach
for key in ("clientJourney","clientMonthJourney"):
 assert home in legacy[key] and media in legacy[key]
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch()
  for width in (1440,768,390):
   page=browser.new_page(viewport={"width":width,"height":900})
   page.route("**/*",lambda r:r.abort())
   page.set_content('<main id="main"></main>')
   page.add_script_tag(content="""
   const root=document.querySelector('main');
   const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
   let current={clientId:'synthetic-a',rows:{}};const read=()=>current;
   let complete;const host={__icareScopedCoachMediaPermissions:()=>new Promise(r=>complete=r)};
   const flags={uploadPhotos:false,viewPhotos:true,uploadDocuments:true,viewResources:false};
   """)
   page.add_script_tag(content=ui+"\nr12MediaSettings(current,root);")
   submit=page.get_by_role("button",name="Save media permissions")
   expect(submit).to_be_disabled()
   page.evaluate("()=>complete(flags)")
   expect(submit).to_be_enabled()
   expect(page.locator("select[name=uploadPhotos]")).to_have_value("no")
   expect(page.locator("select[name=viewPhotos]")).to_have_value("yes")
   expect(page.locator("input[name=expected_viewPhotos]")).to_have_value("yes")
   page.locator("select[name=viewPhotos]").select_option("no")
   assert page.evaluate("Object.fromEntries(new FormData(document.querySelector('form')))")["expected_viewPhotos"]=="yes"
   page.evaluate("()=>{root.replaceChildren();r12MediaSettings(current,root)}")
   page.evaluate("()=>{current={clientId:'synthetic-b',rows:{}};complete(flags)}")
   expect(submit).to_be_disabled()
   page.set_content('<main></main>')
   page.add_script_tag(content="""
   const pages={};const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
   const guard=fn=>fn,heading=(a,b)=>'<h1>'+a+'</h1><p>'+b+'</p>',card=(a,b)=>'<section><h2>'+a+'</h2>'+b+'</section>',line=(a,b)=>'<p>'+h(a)+' '+h(b)+'</p>',notice=a=>'<p>'+h(a)+'</p>';
   """)
   page.add_script_tag(content=home+"\n"+media)
   page.evaluate("""()=>{document.querySelector('main').innerHTML=pages.home({displayName:'<script>synthetic</script>',program:'Foundation',startDate:'2026-12-01',rows:{programs:[{}],workouts:[{},{}],calendar:[],messages:Array(100).fill({})}})}""")
   expect(page.locator(".r12-home-metrics button")).to_have_count(4)
   expect(page.locator(".r12-confirmed-records button")).to_have_count(6)
   expect(page.locator(".r12-connected-client-hero button")).to_have_count(1)
   expect(page.locator(".r12-home-metrics button > strong")).to_have_text(["—","—","—","—"])
   expect(page.locator(".r12-confirmed-records button > strong")).to_have_text(["1","2","0","—","100+","—"])
   expect(page.locator(".r12-home-metrics button svg")).to_have_count(4)
   page.evaluate("()=>{document.querySelector('main').innerHTML=pages.home({displayName:'Synthetic',rows:{calendar:[{date:'2099-12-16',time:'10:00'}]}})}")
   expect(page.locator(".r12-home-metrics button").last).to_contain_text("2099-12-16 · 10:00")
   page.evaluate("()=>{document.querySelector('main').innerHTML=pages.home({displayName:'<script>synthetic</script>',rows:{}})}")
   page.evaluate("""()=>{const r={program:'Test program',startDate:'2026-11-01',durationWeeks:16,pausedDays:0,pauseStartDate:'2026-12-01',programTimezone:'America/Toronto'};document.querySelector('main').innerHTML=pages.home({displayName:'Synthetic',clientId:'test-client',rows:{profile:[r]}})}""")
   expect(page.locator("[data-r12-program-label]")).to_have_text("Test program · Week 5 of 16 · Paused")
   page.evaluate("""()=>{const r={program:'New program',startDate:'2026-11-01',durationWeeks:20,pausedDays:7,pauseStartDate:'2026-12-01',programTimezone:'America/Toronto'};document.querySelector('main').innerHTML=pages.home({displayName:'Synthetic',clientId:'test-client',rows:{profile:[r]}})}""")
   expect(page.locator("[data-r12-program-label]")).to_have_text("New program · Week 4 of 20 · Paused")
   page.evaluate("()=>{document.querySelector('main').innerHTML=pages.home({displayName:'<script>synthetic</script>',rows:{}})}")
   expect(page.locator("main script")).to_have_count(0)
   expect(page.locator("main h1")).to_contain_text("<script>synthetic</script>")
   page.evaluate("()=>{document.querySelector('main').innerHTML=pages.photos({})}")
   expect(page.locator("main form")).to_have_count(0)
   expect(page.locator("main")).to_contain_text("private media controls")
   page.close()
   print("PASS:",engine,width,"media administration UI and Client dashboard safe data binding",flush=True)
  browser.close()
