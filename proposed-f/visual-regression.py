from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image,ImageChops
import io,sys
orig='https://preview.invalid/original'; new='https://preview.invalid/rebuilt'; sources={orig:Path(sys.argv[1]).read_text(encoding='utf-8'),new:(Path(__file__).resolve().parent/'dist/comparison.html').read_text(encoding='utf-8')}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--allow-file-access-from-files'])
 page=b.new_page(viewport={'width':1600,'height':1200}); page.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body=sources[r.request.url]) if r.request.url in sources else r.abort()); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
 for role in ['coach','client']:
  for theme in ['light','dark']:
   for device in ['1440,1080','768,1024','390,844']:
    results=[]
    for url in [orig,new]:
     page.goto(url,wait_until='load');page.select_option('#view','single');page.select_option('#role',role);page.select_option('#mode',theme);page.select_option('#device',device);page.wait_for_timeout(350)
     f=page.locator('iframe').first; f.content_frame.locator('body').wait_for();page.wait_for_timeout(250)
     results.append(f.screenshot(animations='disabled'))
    a,c=map(lambda x:Image.open(io.BytesIO(x)).convert('RGB'),results); box=ImageChops.difference(a,c).getbbox();print(role,theme,device,'MATCH' if not box else 'DIFF '+str(box),flush=True)
 print('page errors',len(errors), errors[:3]);b.close()
