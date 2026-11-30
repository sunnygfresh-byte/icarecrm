"""Review-only: compare the candidate directory against the exact approved archive.

Run from repository root after node build-pages.mjs. Synthetic records only.
No production, credentials, Firebase, Cloudinary, or network APIs.
"""
from pathlib import Path
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import json
import os
import subprocess
import time
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
source = ROOT / 'public' / 'index.html'
body = source.read_bytes()
assert sha256(body).hexdigest() == 'cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef'
headers = dict(line.strip().split(': ', 1) for line in
               (ROOT/'public'/'_headers').read_text().splitlines()
               if line.startswith('  '))
assert "connect-src 'none'" in headers['Content-Security-Policy']
assert "form-action 'none'" in headers['Content-Security-Policy']
rows = [{"id": f"synthetic-{i}", "name": f"Review Client {i+1}",
         "program": "Strength & mobility", "status": "Active",
         "email": "never-render@example.invalid", "notes": "never-render-private"}
        for i in range(9)]
js = """import {renderReadOnlyDirectory} from './proposed-f/integration/read-only-directory.mjs';
const rows=JSON.parse(process.argv[1]); console.log(renderReadOnlyDirectory(rows));"""
markup = subprocess.check_output(['node','--input-type=module','-e',js,json.dumps(rows)],
                                 cwd=ROOT,text=True)
assert '9 of 9 contacts' in markup
assert 'never-render' not in markup and 'synthetic-' not in markup
# Exercise the real adapter, not a test-only replacement or color override.
adapter_js = """import {renderReadOnlyDirectory,mountReadOnlyDirectory} from './proposed-f/integration/read-only-directory.mjs';
console.log(renderReadOnlyDirectory.toString()+'\\n'+mountReadOnlyDirectory.toString());"""
adapter = subprocess.check_output(['node','--input-type=module','-e',adapter_js],
                                  cwd=ROOT,text=True)
mount = '(root,rows)=>{'+adapter+'\nconst grid=root.querySelector(":scope > .contact-grid"); mountReadOnlyDirectory(root,rows); return root.isConnected && grid===root.querySelector(":scope > .contact-grid");}'

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/':
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        for key,value in headers.items():
            self.send_header(key,value)
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=Thread(target=server.serve_forever,daemon=True)
thread.start()
url=f'http://127.0.0.1:{server.server_port}/'
snapshot="""e=>{
 const selectors=['.contact-grid','.contact-card','.contact-head'];
 return Object.fromEntries(selectors.map(sel=>{
   const n=e.querySelector(sel);
   if(!n)throw Error('Missing approved structure: '+sel);
   const s=getComputedStyle(n);
   return [sel,Object.fromEntries(['display','gap','paddingTop','paddingRight',
     'paddingBottom','paddingLeft','borderRadius','fontFamily','fontSize',
     'backgroundColor','color','boxShadow'].map(k=>[k,s[k]]))];
 }));
}"""

def stable_snapshot(directory):
    # The approved runtime schedules design decorators up to 500 ms after iframe load.
    # Font readiness, a quiet period, and repeated identical measurements are required
    # on BOTH sides of the comparison. Do not override CSS or omit any properties.
    directory.evaluate("""async e => {
        const d=e.ownerDocument;
        if(d.fonts) await d.fonts.ready;
        await new Promise(resolve=>d.defaultView.setTimeout(resolve,800));
    }""")
    deadline=time.monotonic()+8
    previous=None
    consecutive=0
    while time.monotonic()<deadline:
        current=directory.evaluate(snapshot)
        consecutive=consecutive+1 if current==previous else 1
        if consecutive>=5:
            return current
        previous=current
        time.sleep(.1)
    raise AssertionError('Directory styles did not stabilize')

try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,chromium_sandbox=True,
            **({'channel':'chrome'} if os.environ.get('ICARE_BROWSER_CHANNEL')=='chrome' else {}))
        try:
            page=browser.new_page(viewport={'width':1600,'height':1100},
                bypass_csp=False,service_workers='block')
            page.set_default_timeout(15000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
            page.goto(url)
            page.select_option('#view','single')
            page.select_option('#role','coach')
            for mode in ['light','dark']:
                for device in ['1440,1080','768,1024','390,844']:
                    page.select_option('#mode',mode)
                    page.select_option('#device',device)
                    page.select_option('#route','clients')
                    frame=page.frame_locator('iframe').first.frame_locator('#mod')
                    directory=frame.locator('.contacts-directory')
                    directory.wait_for(state='visible')
                    # Only synthetic test data is placed in the comparison document.
                    before=stable_snapshot(directory)
                    assert before==stable_snapshot(directory), (mode,device,'Unmodified reference is unstable')
                    assert directory.evaluate(mount,rows), 'Approved container or grid was replaced'
                    cards=directory.locator('.contact-card')
                    assert cards.count()==9
                    assert '9 of 9 contacts' in directory.inner_text()
                    assert directory.locator('button,input,form,a,script,iframe').count()==0
                    after=stable_snapshot(directory)
                    differences = [(selector,key,before[selector][key],after[selector][key])
                                   for selector in before for key in before[selector]
                                   if before[selector][key] != after[selector][key]]
                    assert before==after, (mode,device,differences)
                    overflow=cards.evaluate_all('es=>es.some(e=>e.scrollWidth>e.clientWidth+2)')
                    assert not overflow,(mode,device)
                    print('PASS',mode,device,'directory class/layout/style parity',flush=True)
                    # Capture only computed design tokens from synthetic review. No names, IDs,
                    # workspace contents, credentials, HTML or URLs enter this output.
                    tokens=directory.evaluate("""e=>{
                      const d=e.ownerDocument,w=d.defaultView;
                      const selectors={body:d.body,root:e,heading:e.querySelector('h2'),
                        eyebrow:e.querySelector('.eyebrow'),description:e.querySelector('.titleline p'),
                        count:e.querySelector('#contactCount'),grid:e.querySelector('.contact-grid'),
                        card:e.querySelector('.contact-card'),head:e.querySelector('.contact-head'),
                        name:e.querySelector('.ws-client-link'),program:e.querySelector('.contact-head p'),
                        chips:e.querySelector('.chips'),status:e.querySelector('.pill')};
                      const keys=['display','gap','padding-top','padding-right','padding-bottom','padding-left',
                        'margin-top','margin-bottom','border-radius','border-top-width','border-top-style',
                        'border-top-color','box-shadow','background-color','color','font-family',
                        'font-size','font-weight','line-height','letter-spacing','text-transform',
                        'text-decoration-line','align-items','justify-content','min-height','overflow-wrap'];
                      return Object.fromEntries(Object.entries(selectors).map(([k,n])=>{
                        if(!n) throw Error('Missing token source '+k);
                        const s=w.getComputedStyle(n);
                        return [k,Object.fromEntries(keys.map(p=>[p,s.getPropertyValue(p)]))];
                      }));
                    }""")
                    print('DIRECTORY_STYLE_TOKENS '+json.dumps({'mode':mode,'device':device,'tokens':tokens},separators=(',',':')),flush=True)
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)
