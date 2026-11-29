from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
import hashlib,sys
site=Path(sys.argv[1]).resolve()
assert hashlib.sha256((site/'index.html').read_bytes()).hexdigest()=='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef'
headers=dict(line.strip().split(': ',1) for line in (site/'_headers').read_text().splitlines() if line.startswith('  '))
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  for k,v in headers.items(): self.send_header(k,v)
  super().end_headers()
 def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=site));Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1600,'height':1100}); page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort()); errors=[]; page.on('pageerror',lambda e: errors.append(str(e)))
 page.goto(url);page.wait_for_selector('iframe');
 for role in ['coach','client']:
  page.select_option('#role',role)
  for mode in ['light','dark']:
   page.select_option('#mode',mode)
   for device in ['1440,1080','768,1024','390,844']:
    page.select_option('#device',device)
    f=page.frame_locator('iframe').first
    h=f.locator('.hero').first;h.wait_for(state='visible',timeout=5000)
    info=h.evaluate('(e)=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,overflow:e.scrollWidth>e.clientWidth+2,text:e.innerText})')
    assert info['width']>0 and info['height']>0 and not info['overflow'],info
    assert ('Stronger' in info['text'] or 'stronger' in info['text']),info
    print(role,mode,device,round(info['width']),round(info['height']),'PASS',flush=True)
 # CSP check: browser should reject a same-origin API fetch, even if a future endpoint exists.
 assert page.evaluate("async()=>{try{await fetch('/api/config');return false}catch{return true}}")
 print('same-origin API fetch blocked by CSP: PASS',flush=True)
 print('page errors:',errors[:5],flush=True)
 browser.close()
server.shutdown()
