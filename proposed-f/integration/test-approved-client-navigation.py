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
      link=directory.locator('.ws-client-link').first
      assert link.count()==1
      workspace=frame.locator('.ws-content')
      nav=frame.locator('.ws-modules')
      try:
       link.click()
       workspace.wait_for(state='visible')
       nav.wait_for(state='visible')
       for module in ['overview','contact','calendar','notes','resources','progress','training','forms','photos','privacy','timeline']:
        nav.locator('button[data-action="wsModule:'+module+'"]').click()
        workspace.wait_for(state='visible')
        assert workspace.inner_text().strip(),(mode,device,module)
        assert nav.locator('[aria-current=page]').get_attribute('data-action')=='wsModule:'+module
      except Exception:
       # Diagnostic structure only. No contents, credentials or URLs.
       print('NAVIGATION_DIAGNOSTIC',mode,device,frame.locator('body').evaluate("""e=>({
        viewport:e.ownerDocument.defaultView.innerWidth,
        directory:!!e.querySelector('.contacts-directory'),
        workspace:!!e.querySelector('.ws-content'),
        locked:e.classList.contains('vault-locked'),
        editorOpen:!!e.querySelector('#editorDialog[open]')
       })"""),flush=True)
       raise
      print('PASS approved fictional coach client navigation',mode,device,flush=True)
     finally:page.close()
  finally:browser.close()
finally:
 server.shutdown();server.server_close();thread.join(timeout=5)
