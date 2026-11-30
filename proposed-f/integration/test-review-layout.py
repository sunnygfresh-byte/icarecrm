"""Synthetic responsive checks on the actual isolated review renderer.
No production records, live network, credentials, or exact profile parity claims.
"""
from pathlib import Path
import json
import os
import subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
script="""
import {renderDirectoryPage} from './proposed-f/integration/directory-page.mjs';
const rows=[{id:'synthetic',name:'Synthetic Client',program:'Stronger 50+',status:'Active'}];
const ref='a'.repeat(64),nonce='b'.repeat(48);
const p={profile:{name:'Synthetic Client',status:'Active',program:'Stronger 50+',goal:'Long text '+('X'.repeat(180)),email:'sample@example.invalid',phone:'000'},counts:{events:1,notes:1,resources:1,progress:1,forms:1},sessionsRecorded:1};
const pages={};
for(const mode of ['light','dark']){
 const avatar={status:'available',url:'/api/auth?directory='+mode+'&profiles=1&profile='+ref+'&module=media&file='+'c'.repeat(64)+'&inline-avatar=1'};
 pages[mode]={directory:renderDirectoryPage(rows,mode,60,nonce,{references:new Map([['synthetic',ref]])},new Map([['synthetic',avatar]])),overview:renderDirectoryPage(rows,mode,60,nonce,{profile:p,reference:ref,avatar})};
 for(const module of ['events','notes','resources','progress','forms','training','media']){
  const profile={profile:{name:'Synthetic Client'},module,records:[{title:'Saved synthetic record',fields:[['Long field','X'.repeat(180)],['Value',0]],...(module==='media'?{fileRef:'c'.repeat(64)}:{})}]};
  pages[mode][module]=renderDirectoryPage(rows,mode,60,nonce,{profile,reference:ref});
 }
}
console.log(JSON.stringify(pages));
"""
pages=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True))
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,chromium_sandbox=True,**({'channel':'chrome'} if os.environ.get('ICARE_BROWSER_CHANNEL')=='chrome' else {}))
 try:
  page=browser.new_page(service_workers='block')
  page.route('**/*',lambda r:r.abort())
  for mode,views in pages.items():
   for width in [320,390,768,800,1440]:
    page.set_viewport_size({'width':width,'height':900})
    for view,html in views.items():
     page.set_content(html)
     assert page.locator('#privateRoster').inner_text(),(mode,width,view)
     assert page.locator('form,input,iframe').count()==0,(mode,width,view)
     if view in ['directory','overview']:
      assert page.locator('.review-avatar img').count()==1,(mode,width,view)
      assert page.locator('.review-avatar img').evaluate("e=>e.getBoundingClientRect().width===64 && e.getBoundingClientRect().height===64"),(mode,width,view,'portrait size')
     assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2'),(mode,width,view,'page overflow')
     assert not page.locator('.contact-card').evaluate_all('es=>es.some(e=>e.scrollWidth>e.clientWidth+2)'),(mode,width,view,'card overflow')
     assert page.locator('.review-bar a').evaluate_all('es=>es.every(e=>e.getBoundingClientRect().height>=47)'),(mode,width,view,'touch target')
     assert page.locator('a').evaluate_all("es=>es.every(e=>e.getAttribute('href').startsWith('/api/auth'))"),(mode,width,view,'external link')
    print('PASS actual read-only review screens',mode,width,flush=True)
 finally:
  browser.close()
