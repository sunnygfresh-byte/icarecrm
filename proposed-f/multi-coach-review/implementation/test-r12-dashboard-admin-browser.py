# Real browser execution of staged dashboard/admin UI, with only synthetic confirmed data.
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1]);source=Path(__file__).parent
coach=json.loads(re.search(r'<script id="coach-app" type="application/json">([\s\S]*?)</script>',(root/"scoped-coach.html").read_text(encoding="utf8"))[1])
ui=(source/"r12-dashboard-admin-ui.js").read_text(encoding="utf8")
domain=(source/"r12-dashboard-admin-domain.mjs").read_text(encoding="utf8").replace("export function ","function ")
assert ui.strip() in coach and domain.strip() in coach
with sync_playwright() as p:
 browser=p.chromium.launch()
 page=browser.new_page()
 page.route("**/*",lambda r:r.abort())
 page.set_content('<main id="main"></main>')
 page.add_script_tag(content="""
 const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
 let current={clientId:'synthetic-a',rows:{profile:[{displayName:'Synthetic A'}],workouts:[{},{}],calendar:[],messages:[{}]}};
 const read=()=>current;
 let result;const host={__icareScopedCoachCommunication:()=>new Promise(r=>result=r)};
 const root=document.querySelector('main');
 """)
 page.add_script_tag(content=domain+"\n"+ui+"\ndashboardSummary(current,root);messagingSettings(current,root);")
 expect(page.locator(".metrics button")).to_have_count(4)
 expect(page.locator(".metrics button b")).to_have_text(["—","—","—","—"])
 expect(page.locator(".r12-scoped-records .row strong")).to_have_text(["2","0","—","1"])
 expect(page.locator(".metrics button").first).to_have_attribute("data-route","clients")
 submit=page.get_by_role("button",name="Save messaging permissions")
 expect(submit).to_be_disabled()
 page.evaluate("result({read:true,send:false})")
 expect(submit).to_be_enabled()
 expect(page.locator("select[name=read]")).to_have_value("yes")
 expect(page.locator("select[name=send]")).to_have_value("no")
 page.evaluate("root.replaceChildren();messagingSettings(current,root);")
 expect(submit).to_be_disabled()
 page.evaluate("current={clientId:'synthetic-b',rows:{}};result({read:true,send:true})")
 expect(submit).to_be_disabled()
 page.close();browser.close()
print("PASS: dashboard renders confirmed scoped counts and administrative form fails closed on stale client selection (offline Chromium).")
