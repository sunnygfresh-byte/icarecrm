# Offline browser integration, no external requests or credentials.
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
coach=json.loads(re.search(r'<script id="coach-app" type="application/json">([\s\S]*?)</script>',(root/"scoped-coach.html").read_text(encoding="utf8"))[1])
legacy=json.loads(re.search(r'<script id="legacy" type="application/json">([\s\S]*?)</script>',(root/"approved-client.html").read_text(encoding="utf8"))[1])
# Extract actual patched capture handlers; invoke in a browser with a minimal test shell.
# No demo code, authentication, or provider is executed.
def handler(code,anchor):
 start=code.index(anchor)
 end=code.index("},true);",start)+len("},true);")
 return code[start:end]
media=(Path(__file__).with_name("multi-native-media.js")).read_text(encoding="utf8")
with sync_playwright() as p:
 browser=p.chromium.launch()
 for role,code,click,submit in [
  ("coach",coach,"window.addEventListener('click',e=>{","window.addEventListener('submit',e=>{"),
  ("client",legacy["clientJourney"],"document.addEventListener('click',e=>{if(e.target?.closest?.('[data-private-media]'))return;","document.addEventListener('submit',async e=>{if(e.target?.closest?.('[data-private-media]'))return;"),
  ("client-month",legacy["clientMonthJourney"],"document.addEventListener('click',e=>{if(e.target?.closest?.('[data-private-media]'))return;","document.addEventListener('submit',async e=>{if(e.target?.closest?.('[data-private-media]'))return;")
 ]:
  page=browser.new_page()
  page.route("**/*",lambda r:r.fulfill(status=200,content_type="text/html",body='<main id="main"></main>') if r.request.url=="https://offline.example.test/" else r.abort())
  page.goto("https://offline.example.test/")
  assert page.evaluate("isSecureContext && !!crypto.subtle")
  page.evaluate("""role=>{document.body.dataset.scopedRoute='clients';document.body.dataset.icareModule='photos';
  const u={getIdToken:async()=>'synthetic'};window.currentUser=()=>u;
  window.session={clientId:'synthetic-browser',permissions:{viewProfile:true,viewResources:true,viewPhotos:true,uploadPhotos:true,uploadDocuments:true}};
  window.context=()=>session;window.calls=[];window.consent=false;
  window.fetch=async(path,init={})=>{calls.push([path,init.method||'GET']);if(path.endsWith('/consent')){if(init.method==='POST'){window.consent=init.body==='true';return new Response(null,{status:204});}return Response.json({granted:consent});}
  if(init.method==='POST')return new Response(null,{status:204});
  if(/\\/[a-f0-9]{64}$/.test(path))return new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png'}});
  return Response.json({items:['a'.repeat(64)]});};}""",role)
  page.add_script_tag(content=handler(code,click)+"\n"+handler(code,submit))
  page.add_script_tag(content=media+"\nmountNativeMedia(window,context,currentUser,"+("true" if role=="coach" else "false")+");")
  panel=page.locator("[data-private-media]")
  if role!="coach":
   box=panel.get_by_role("checkbox").first
   expect(box).to_be_enabled()
   box.check()
   expect(box).to_be_checked()
  # Actual input event and click must pass the connected capture handlers.
  file=panel.locator('input[type=file]:visible').first
  expect(file).to_be_visible()
  file.set_input_files({"name":"synthetic.png","mimeType":"image/png","buffer":b"\x89PNG\r\n\x1a\nsynthetic"})
  form=file.locator("xpath=ancestor::form")
  form.get_by_role("button",name="Upload",exact=True).click()
  expect(panel.get_by_role("status")).to_have_text("Upload confirmed.")
  assert page.evaluate("calls.some(x=>x[1]==='POST'&&/\\/[a-f0-9]{64}$/.test(x[0]))")
  if role!="coach":
   box.uncheck()
   expect(box).not_to_be_checked()
   expect(box).to_be_enabled()
   assert page.evaluate("consent") is False
  page.close()
 browser.close()
print("PASS: real Chromium media form/click events in Coach and both Client variants with mocked provider; not live verification.")
