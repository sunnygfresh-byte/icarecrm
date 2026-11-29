from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
source=Path(sys.argv[1]).read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(**({'executable_path':'/usr/bin/chromium'} if Path('/usr/bin/chromium').is_file() else {}),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':1600,'height':1100});page.set_default_timeout(8000)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(source,wait_until='domcontentloaded');page.select_option('#view','single')
 for role in ['coach','client']:
  page.select_option('#role',role)
  for mode in ['light','dark']:
   page.select_option('#mode',mode)
   for dev in ['1440,1080','768,1024','390,844']:
    page.select_option('#device',dev)
    hero=page.frame_locator('iframe').locator('.hero.hybrid');hero.wait_for(state='visible')
    d=hero.evaluate('''e=>{let s=getComputedStyle(e),p=getComputedStyle(e,'::before');return {w:e.offsetWidth,h:e.offsetHeight,gradient:s.backgroundImage,opacity:p.opacity,imageLength:p.backgroundImage.length,title:e.querySelector('h2')?.innerText,over:e.scrollWidth>e.clientWidth}}''')
    assert (d['imageLength']>100000 if role=='client' else d['imageLength']<100000), d
    assert not d['over'],d
    print(role,mode,dev,d['w'],d['h'],d['title'],flush=True)
 assert not errors,errors
 b.close()
