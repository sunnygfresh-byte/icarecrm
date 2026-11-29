"""Browser test with content injection (not native URL navigation). Uses fictional data only."""
from pathlib import Path
import sys,json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent
reference=Path(sys.argv[1]).read_text(encoding='utf-8')
preview=Path(sys.argv[2]).read_text(encoding='utf-8')
routes={'clients':'Contacts','training':'Training','calendar':'Client calendar','messages':'Notes & resources','progress':'Progress & logs','forms':'Journey forms','notes':'Notes & resources','backups':'Data & backups'}

def frame(page, selector):
    f=page.locator(selector).element_handle().content_frame()
    f.locator('#main').wait_for(state='visible',timeout=8000)
    return f

def signature(f):
    return f.evaluate('''()=>Array.from(document.querySelectorAll('#main .hero,#main .metric,#main .card,#main h2,#main h3,#nav .navbtn,#dock .navbtn')).map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return [e.tagName,e.className.baseVal??e.className,[r.x,r.y,r.width,r.height].map(x=>Math.round(x*100)/100),s.fontFamily,s.fontSize,s.color,s.backgroundColor,s.borderRadius,s.padding,s.boxShadow]})''')

with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for w,h in [(1440,1080),(768,1024),(390,844)]:
        a=b.new_page(viewport={'width':max(w+200,1600),'height':h+300});a.set_content(reference,wait_until='domcontentloaded');a.select_option('#view','single');a.select_option('#role','coach');a.select_option('#mode','light');a.select_option('#device',f'{w},{h}');a.click('#actual');orig=frame(a,'iframe')
        c=b.new_page(viewport={'width':w,'height':h});errors=[];c.on('pageerror',lambda e:errors.append(str(e)));c.set_content(preview,wait_until='domcontentloaded');candidate=frame(c,'#portal')
        assert orig.locator('#payload').evaluate('(e)=>JSON.stringify(JSON.parse(e.textContent))')==candidate.locator('#payload').evaluate('(e)=>JSON.stringify(JSON.parse(e.textContent))'), 'Payload mismatch'
        orig.wait_for_timeout(400);candidate.wait_for_timeout(400)
        assert signature(orig)==signature(candidate),f'Computed style/layout difference at {w}'
        assert 'dark' not in candidate.locator('body').get_attribute('class').split()
        candidate.locator('#f-theme').click();assert 'dark' in candidate.locator('body').get_attribute('class').split();candidate.locator('#f-theme').click();assert 'dark' not in candidate.locator('body').get_attribute('class').split()
        for route,label in routes.items():
            candidate.evaluate('(id)=>route(id)',route)
            inner=candidate.locator('#mod').element_handle().content_frame()
            inner.get_by_text(label,exact=False).first.wait_for(state='attached',timeout=8000)
            candidate.evaluate('route("home")');candidate.locator('.hero').wait_for()
        assert not errors,errors
        print(f'{w}x{h}: matching payload and dashboard computed layout/style; light/dark toggle; all 8 demo routes; no uncaught JS errors',flush=True)
        a.close();c.close()
    b.close()
