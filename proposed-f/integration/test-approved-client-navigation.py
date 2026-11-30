"""Approved coach template: exercise real client navigation with synthetic records.
No source change, network connection, live credentials, or production data.
"""
from pathlib import Path
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import os
import json
import subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
body=(ROOT/'public/index.html').read_bytes()
assert sha256(body).hexdigest()=='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef'
headers=dict(line.strip().split(': ',1) for line in (ROOT/'public/_headers').read_text().splitlines() if line.startswith('  '))
assert "connect-src 'none'" in headers['Content-Security-Policy']
assert "form-action 'none'" in headers['Content-Security-Policy']
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path!='/':
   self.send_error(404)
   return
  self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  for k,v in headers.items():self.send_header(k,v)
  self.send_header('Content-Length',str(len(body)))
  self.end_headers()
  self.wfile.write(body)
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
url=f'http://127.0.0.1:{server.server_port}/'
snapshot_path=os.environ.get('ICARE_SYNTHETIC_SNAPSHOT')
snapshot=json.loads(Path(snapshot_path).read_text()) if snapshot_path else None
if snapshot is not None:
 assert snapshot['format']=='synthetic-test-v1'
 assert [c['id'] for c in snapshot['state']['clients']]==['a','b']
 assert [c['name'] for c in snapshot['state']['clients']]==['Synthetic A','Synthetic B']
# The comparison shell centers/scales a sandboxed iframe which contains a
# second iframe. Resolve actual browser hit targets through both frame boundaries.
# Do not dispatch a synthetic click, force a click, modify CSS, or disable security.
HIT_TEST="""selector=>{
 const outer=document.querySelector('#stage iframe');
 const od=outer?.contentDocument;
 const inner=od?.querySelector('#mod');
 const d=inner?.contentDocument;
 const el=d?.querySelector(selector);
 if(!el)return {error:'target unavailable',outer:!!outer,inner:!!inner};
 const box=el.getBoundingClientRect();
 const bounds=(frame)=>{const r=frame.getBoundingClientRect();const sx=r.width/frame.offsetWidth,sy=r.height/frame.offsetHeight;return {x:r.left+frame.clientLeft*sx,y:r.top+frame.clientTop*sy,sx,sy};};
 const a=bounds(outer),b=bounds(inner);
 const label=n=>n?{tag:n.tagName,id:n.id||'',route:n.getAttribute('data-route'),action:n.getAttribute('data-action')}:null;
 const hits=[];
 for(const fy of [.5,.25,.75])for(const fx of [.5,.25,.75]){
  const x=box.left+box.width*fx,y=box.top+box.height*fy;
  const ox=b.x+x*b.sx,oy=b.y+y*b.sy;
  const px=a.x+ox*a.sx,py=a.y+oy*a.sy;
  const top=document.elementFromPoint(px,py),middle=od.elementFromPoint(ox,oy),target=d.elementFromPoint(x,y);
  if(top===outer&&middle===inner&&target&&el.contains(target)){
   return {x:px,y:py,hit:label(target)};
  }
  hits.push({top:label(top),middle:label(middle),target:label(target)});
 }
 return {error:'no exposed pointer hit',hits,viewport:od.defaultView.innerWidth};
}"""
def click_visible(page,locator,selector):
 locator.scroll_into_view_if_needed()
 # Capture event evidence in the actual documents before the click. Events are
 # observed only; no cancellation, navigation override or DOM changes.
 page.evaluate("""()=>{
  window.__navigationClicks=[];
  const outer=document.querySelector('#stage iframe'),od=outer?.contentDocument,d=od?.querySelector('#mod')?.contentDocument;
  for(const [name,doc] of [['shell',document],['portal',od],['module',d]])if(doc){
   const handler=e=>{
    const t=e.target.closest?.('a,button,[data-action],[data-route]')||e.target;
    window.__navigationClicks.push({layer:name,tag:t.tagName,id:t.id||'',route:t.getAttribute('data-route'),action:t.getAttribute('data-action'),clientLink:t.getAttribute('data-client-link')});
   };
   doc.addEventListener('click',handler,{capture:true,once:true});
  }
 }""")
 result=page.evaluate(HIT_TEST,selector)
 if 'error' in result:
  # scroll_into_view_if_needed only checks the inner viewport, not the fixed
  # navigation dock in the surrounding portal. First attempt ordinary scrolling
  # to expose the target, without changing any style, layout, or click handler.
  print('SCROLL_REQUIRED',selector,flush=True)
  locator.evaluate("""e=>e.scrollIntoView({block:'center',inline:'center',behavior:'instant'})""")
  page.wait_for_timeout(150)
  result=page.evaluate(HIT_TEST,selector)
  if 'error' in result:
   # Center inside the inner scrolling document, then move the enclosing portal
   # so the target lies above the fixed dock. Scroll positions are clamped by
   # the browser's actual scroll ranges. No force click or hidden overlay.
   for offset in [0, -96, 96, -192, 192]:
    geometry=page.evaluate("""([selector,offset])=>{
     const o=document.querySelector('#stage iframe')?.contentDocument;
     const i=o?.querySelector('#mod'),d=i?.contentDocument,e=d?.querySelector(selector);
     if(!e)return null;
     const iw=d.defaultView,ow=o.defaultView;
     const r=e.getBoundingClientRect();
     iw.scrollBy({top:r.top+r.height/2-iw.innerHeight/2,behavior:'instant'});
     const b=i.getBoundingClientRect(),q=e.getBoundingClientRect();
     const dock=o.querySelector('.dock');
     const dr=dock?.getBoundingClientRect();
     const bottom=dr&&dr.height&&dr.top>0?Math.min(ow.innerHeight,dr.top):ow.innerHeight;
     ow.scrollBy({top:b.top+i.clientTop+q.top+q.height/2-bottom/2+offset,behavior:'instant'});
     return {innerScroll:iw.scrollY,outerScroll:ow.scrollY,innerHeight:iw.innerHeight,portalHeight:ow.innerHeight,dockTop:dr?.top??null};
    }""",[selector,offset])
    page.wait_for_timeout(150)
    result=page.evaluate(HIT_TEST,selector)
    if 'error' not in result:
     print('EXPOSED_BY_NORMAL_SCROLL',selector,geometry,flush=True)
     break
   if 'error' in result:print('SCROLL_GEOMETRY',geometry,flush=True)
 assert 'error' not in result,result
 page.mouse.click(result['x'],result['y'])
 clicks=page.evaluate('window.__navigationClicks')
 print('POINTER_TARGET',json.dumps(clicks),flush=True)
 assert any(x['layer']=='module' and ((x['clientLink']=='a' if '[data-client-link="a"]' in selector else bool(x['clientLink'])) if '.ws-client-link' in selector else x['action']==selector.split('"')[1]) for x in clicks),clicks

try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,chromium_sandbox=True,**({'channel':'chrome'} if os.environ.get('ICARE_BROWSER_CHANNEL')=='chrome' else {}))
  try:
   for mode in ['light','dark']:
    for device in ['1440,1080','768,1024','390,844']:
     print('START approved fictional coach navigation',mode,device,flush=True)
     # Each case starts from a new document: the comparison controls replace
     # outer and inner srcdoc frames asynchronously. Do not click a stale frame.
     page=browser.new_page(viewport={'width':1600,'height':1100},bypass_csp=False,service_workers='block')
     try:
      page.set_default_timeout(15000)
      page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
      page.goto(url)
      page.select_option('#view','single')
      page.select_option('#role','coach')
      page.select_option('#mode',mode)
      page.select_option('#device',device)
      page.select_option('#route','clients')
      frame=page.frame_locator('iframe').first.frame_locator('#mod')
      directory=frame.locator('.contacts-directory')
      directory.wait_for(state='visible')
      # The locked reference uses delayed decorators (up to 500 ms).
      # Wait for the final mounted document and fonts before real pointer input.
      directory.evaluate("""async e=>{
       if(e.ownerDocument.fonts) await e.ownerDocument.fonts.ready;
       await new Promise(r=>e.ownerDocument.defaultView.setTimeout(r,900));
      }""")
      directory.wait_for(state='visible')
      if snapshot is not None:
       # Test-only fixture injection into the original offline renderer. The
       # approved archive and its no-network CSP are unchanged. No real data.
       directory.evaluate("""(e,s)=>{
        const w=e.ownerDocument.defaultView;
        w.__syntheticTestSnapshot=structuredClone(s);
        try{w.eval('state=structuredClone(window.__syntheticTestSnapshot); render();');}
        finally{delete w.__syntheticTestSnapshot;}
       }""",snapshot['state'])
       directory.get_by_text('Synthetic A',exact=True).first.wait_for(state='visible')
      client_selector='.contacts-directory .ws-client-link'+('[data-client-link="a"]' if snapshot is not None else '')
      link=frame.locator(client_selector).first
      assert link.count()==1
      workspace=frame.locator('.ws-content')
      nav=frame.locator('.ws-modules')
      try:
       if snapshot is not None:
        assert link.get_attribute('data-client-link')=='a'
        assert 'Synthetic A' in link.inner_text()
       click_visible(page,link,client_selector)
       workspace.wait_for(state='visible')
       nav.wait_for(state='visible')
       modules=['overview','contact','calendar','notes','resources','progress','training','forms','photos','privacy','timeline'] if snapshot is None else ['overview','contact','calendar','notes','resources','progress','forms']
       for module in modules:
        selector='button[data-action="wsModule:'+module+'"]'
        click_visible(page,nav.locator(selector),selector)
        workspace.wait_for(state='visible')
        assert workspace.inner_text().strip(),(mode,device,module)
        assert nav.locator('[aria-current=page]').get_attribute('data-action')=='wsModule:'+module
        if snapshot is not None:
         if module=='contact':assert '555-0100' in workspace.inner_text()
         if module=='notes':
          assert 'Persisted note' in workspace.inner_text()
          assert 'Never change' not in workspace.inner_text()
         if module=='resources':assert 'test.pdf' in workspace.inner_text()
         if module=='progress':assert '73.4' in workspace.inner_text()
         if module=='forms':assert 'Synthetic reviewed form' in workspace.inner_text()
      except Exception as error:
       # Inspect from the stable top-level document, even if #mod was removed.
       # Preserve the original exception; diagnostic failures cannot mask it.
       print('ORIGINAL_NAVIGATION_ERROR',type(error).__name__,str(error)[:1500],flush=True)
       try:
        print('NAVIGATION_DIAGNOSTIC',mode,device,page.evaluate("""()=>{
         const outer=document.querySelector('#stage iframe'),od=outer?.contentDocument,d=od?.querySelector('#mod')?.contentDocument;
         return {outer:!!outer,inner:!!d,portalHome:!!od?.querySelector('.hero.hybrid'),directory:!!d?.querySelector('.contacts-directory'),workspace:!!d?.querySelector('.ws-content'),locked:!!d?.body?.classList.contains('vault-locked'),clicks:window.__navigationClicks||[]};
        }"""),flush=True)
       except Exception as diagnostic:
        print('DIAGNOSTIC_UNAVAILABLE',type(diagnostic).__name__,flush=True)
       raise
      print('PASS approved fictional coach client navigation' if snapshot is None else 'PASS persisted synthetic snapshot in approved renderer',mode,device,flush=True)
     finally:page.close()
  finally:browser.close()
finally:
 server.shutdown();server.server_close();thread.join(timeout=5)
