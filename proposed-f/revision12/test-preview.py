"""Run the locked Revision 12 artifact at a real loopback origin.
No browser sandbox, CSP, iframe, or application security bypasses.
"""
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import sys
import os
from playwright.sync_api import sync_playwright

source = Path(sys.argv[1]).resolve()
body = source.read_bytes()
expected = 'cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef'
assert sha256(body).hexdigest() == expected, 'Approved design checksum mismatch'
headers = dict(line.strip().split(': ', 1) for line in
               source.with_name('_headers').read_text().splitlines()
               if line.startswith('  '))
csp = headers['Content-Security-Policy']
assert "connect-src 'none'" in csp and "form-action 'none'" in csp
probe_requests = []

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            for key, value in headers.items():
                self.send_header(key, value)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/__csp_probe__':
            probe_requests.append(self.path)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'Unexpected request')
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
thread = Thread(target=server.serve_forever, daemon=True)
thread.start()
url = f'http://127.0.0.1:{server.server_port}/'
try:
    with sync_playwright() as pw:
        # CI uses the OS-installed Chrome with its supported sandbox profile.
        browser = pw.chromium.launch(headless=True, chromium_sandbox=True, **({'channel': 'chrome'} if os.environ.get('ICARE_BROWSER_CHANNEL') == 'chrome' else {}))
        try:
            page = browser.new_page(viewport={'width': 1600, 'height': 1100},
                                    bypass_csp=False, service_workers='block')
            page.set_default_timeout(15000)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            # Block external requests; the real HTTP server and real CSP enforce local requests.
            page.route('**/*', lambda route: route.continue_()
                       if route.request.url.startswith(url) else route.abort())
            response = page.goto(url, wait_until='domcontentloaded')
            assert response.ok and response.headers['content-security-policy'] == csp
            assert page.evaluate('location.origin') == url.rstrip('/')
            page.select_option('#view', 'single')
            for role in ['coach', 'client']:
                page.select_option('#role', role)
                for mode in ['light', 'dark']:
                    page.select_option('#mode', mode)
                    for dev in ['1440,1080', '768,1024', '390,844']:
                        page.select_option('#device', dev)
                        hero = page.frame_locator('iframe').locator('.hero.hybrid')
                        hero.wait_for(state='visible')
                        d = hero.evaluate('''e=>{let s=getComputedStyle(e),p=getComputedStyle(e,'::before');return {w:e.offsetWidth,h:e.offsetHeight,gradient:s.backgroundImage,opacity:p.opacity,imageLength:p.backgroundImage.length,title:e.querySelector('h2')?.innerText,over:e.scrollWidth>e.clientWidth}}''')
                        assert (d['imageLength'] > 100000 if role == 'client' else d['imageLength'] < 100000), d
                        assert not d['over'], d
                        print(role, mode, dev, d['w'], d['h'], d['title'], flush=True)
            assert not errors, errors
            # Require an actual CSP violation, not merely a network interception or 404.
            result = page.evaluate("""async () => {
              let violation = null;
              const listener = e => {
                if (e.effectiveDirective === 'connect-src' &&
                    e.blockedURI.endsWith('/__csp_probe__')) violation = e.disposition;
              };
              document.addEventListener('securitypolicyviolation', listener);
              let blocked = false;
              try { await fetch('/__csp_probe__'); } catch { blocked = true; }
              for (let i=0; i<50 && !violation; i++) await new Promise(r=>setTimeout(r,20));
              document.removeEventListener('securitypolicyviolation', listener);
              return {blocked, violation};
            }""")
            assert result == {'blocked': True, 'violation': 'enforce'}, result
            assert not probe_requests, 'CSP probe reached the server'
            print('PASS: locked design, 12 role/theme/device layouts, enforced CSP', flush=True)
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)
