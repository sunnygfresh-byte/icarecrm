"""Offline WebKit/Chromium media tests. Actual staged handlers; all provider calls mocked."""
import json,re,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1])
def payload(name,key):
 return json.loads(re.search(r'<script id="'+key+r'" type="application/json">([\s\S]*?)</script>',(root/name).read_text(encoding="utf8"))[1])
coach=payload("scoped-coach.html","coach-app")
legacy=payload("approved-client.html","legacy")
def handler(code,anchor):
 start=code.index(anchor);end=code.index("},true);",start)+len("},true);");return code[start:end]
guard="if(e.target?.closest?.('[data-private-media]'))return;"
media=Path(__file__).with_name("multi-native-media.js").read_text(encoding="utf8")
setup=r"""
document.body.dataset.scopedRoute='clients';document.body.dataset.icareModule='photos';
window.calls=[];window.consents={'client-photo':false,'client-document':false};
window.delayHash=false;window.hashWaiting=false;window.releaseHash=null;
const originalDigest=crypto.subtle.digest.bind(crypto.subtle);
Object.defineProperty(crypto.subtle,'digest',{configurable:true,value:async (...args)=>{
 if(delayHash){hashWaiting=true;await new Promise(r=>releaseHash=r);hashWaiting=false;}
 return originalDigest(...args);
}});
window.delayToken=false;window.tokenWaiting=false;window.releaseToken=null;
const u={getIdToken:async()=>{if(delayToken){tokenWaiting=true;await new Promise(r=>releaseToken=r);tokenWaiting=false;}return 'synthetic';}};
window.currentUser=()=>u;
window.session={clientId:'synthetic-browser',permissions:{viewProfile:true,viewResources:true,viewPhotos:true,uploadPhotos:true,uploadDocuments:true}};
window.context=()=>session;
window.revoked=[];const revoke=URL.revokeObjectURL.bind(URL);
URL.revokeObjectURL=url=>{revoked.push(url);revoke(url);};
window.fetch=async(path,init={})=>{
 const [,kind,suffix]=path.match(/\/(avatar|attachment|client-photo|client-document)(?:\/([^/]+))?$/)||[];
 const method=init.method||'GET';calls.push({kind,suffix:suffix||'',method});
 if(suffix==='consent'){
  if(method==='POST'){consents[kind]=init.body==='true';return new Response(null,{status:204});}
  return Response.json({granted:consents[kind]});
 }
 if(method==='POST')return new Response(null,{status:204});
 if(suffix)return new Response(kind.includes('document')||kind==='attachment'?'%PDF-1.4 synthetic':new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':kind.includes('document')||kind==='attachment'?'application/pdf':'image/png'}});
 return Response.json({items:['a'.repeat(64)]});
};
"""
def section(panel,title):
 return panel.get_by_role("heading",name=title,exact=True).locator("xpath=parent::*")
def upload(sec,mime,name,body):
 f=sec.locator('input[type=file]:visible');expect(f).to_be_visible()
 f.set_input_files({"name":name,"mimeType":mime,"buffer":body})
 sec.get_by_role("button",name="Upload",exact=True).click()
def consent(sec,enabled):
 box=sec.get_by_role("checkbox");expect(box).to_be_enabled()
 box.set_checked(enabled);expect(box).to_be_enabled();expect(box).to_be_checked(checked=enabled)
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch()
  for role in ("coach","client","client-month"):
   opts={"viewport":{"width":1440,"height":900}} if role=="coach" else p.devices["iPhone 13"]
   page=browser.new_page(**opts)
   page.route("**/*",lambda r:r.fulfill(status=200,content_type="text/html",body='<meta name="viewport" content="width=device-width, initial-scale=1"><main id="main"></main>') if r.request.url=="https://offline.example.test/" else r.abort())
   page.goto("https://offline.example.test/")
   assert page.evaluate("isSecureContext && !!crypto.subtle")
   page.evaluate("()=>{"+setup+"}")
   if role=="coach":
    page.add_script_tag(content=handler(coach,"window.addEventListener('click',e=>{")+ "\n"+handler(coach,"window.addEventListener('submit',e=>{"))
   else:
    code=legacy["clientJourney" if role=="client" else "clientMonthJourney"]
    page.add_script_tag(content=handler(code,"document.addEventListener('click',e=>{"+guard)+"\n"+handler(code,"document.addEventListener('submit',async e=>{"+guard))
   page.add_script_tag(content=media+"\nmountNativeMedia(window,context,currentUser,"+("true" if role=="coach" else "false")+");")
   panel=page.locator("[data-private-media]")
   doc=section(panel,"Attachments" if role=="coach" else "Client resources and documents")
   if role!="coach":
    photo=section(panel,"Progress photos")
    consent(doc,True)
    assert page.evaluate("consents['client-document']&&!consents['client-photo']")
    expect(photo.locator("input[type=file]")).to_be_hidden()
   upload(doc,"application/pdf","fixture.pdf",b"%PDF-1.4 synthetic")
   expect(panel.get_by_role("status")).to_have_text("Upload confirmed.")
   doc.get_by_role("button",name="Download attachment 1").click()
   link=doc.get_by_role("link",name="Download PDF")
   expect(link).to_have_attribute("href",re.compile("^blob:"))
   url=link.get_attribute("href")
   if role!="coach":
    consent(doc,False)
    expect(link).to_have_count(0)
    assert page.evaluate("(url)=>revoked.includes(url)",url)
    consent(photo,True)
    page.evaluate("delayHash=true")
    upload(photo,"image/png","fixture.png",b"\x89PNG\r\n\x1a\nsynthetic")
    page.wait_for_function("hashWaiting===true")
    before=page.evaluate("calls.filter(c=>c.kind==='client-photo'&&c.method==='POST'&&c.suffix!=='consent').length")
    consent(photo,False)
    page.evaluate("delayHash=false;releaseHash()")
    page.wait_for_function("hashWaiting===false")
    expect(panel.get_by_role("status")).to_have_text("Upload not confirmed. Check the file and retry.")
    assert page.evaluate("calls.filter(c=>c.kind==='client-photo'&&c.method==='POST'&&c.suffix!=='consent').length")==before
    # Revocation while ID token acquisition is pending must prevent dispatch.
    consent(photo,True)
    page.evaluate("delayToken=true")
    upload(photo,"image/png","fixture.png",b"\x89PNG\r\n\x1a\nsynthetic")
    page.wait_for_function("tokenWaiting===true")
    page.evaluate("delayToken=false")
    consent(photo,False)
    page.evaluate("releaseToken()")
    page.wait_for_function("tokenWaiting===false")
    expect(panel.get_by_role("status")).to_have_text("Upload not confirmed. Check the file and retry.")
    assert page.evaluate("calls.filter(c=>c.kind==='client-photo'&&c.method==='POST'&&c.suffix!=='consent').length")==before
    assert page.evaluate("!consents['client-photo']&&!consents['client-document']")
   else:
    page.evaluate("document.querySelector('main').replaceChildren()")
    page.wait_for_function("(url)=>revoked.includes(url)",arg=url)
   page.close()
   print("PASS:",engine,role,"PDF interactions, independent consent/race guards or URL teardown",flush=True)
  browser.close()
print("PASS: cross-engine private media browser matrix; mocked services, not live.")
