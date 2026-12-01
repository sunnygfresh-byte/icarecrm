from playwright.sync_api import sync_playwright,expect
from urllib.request import urlopen
import os,subprocess,time
assert os.environ.get('FIRESTORE_EMULATOR_HOST')=='127.0.0.1:8080'
assert os.environ.get('FIREBASE_AUTH_EMULATOR_HOST')=='127.0.0.1:9099'
base='http://127.0.0.1:4175/'

# The approved comparison uses a scaled iframe inside a second framed preview.
# Resolve real pointer coordinates through all ancestor frames instead of
# assuming Playwright's transformed-frame bounding box is the actual hit target.
HIT="""(el,offset)=>{
 const win=el.ownerDocument.defaultView;
 const box=el.getBoundingClientRect();
 const project=(w,x,y)=>{
   const f=w.frameElement,r=f.getBoundingClientRect(),sx=r.width/f.offsetWidth,sy=r.height/f.offsetHeight;
   return {x:r.left+(f.clientLeft+x)*sx,y:r.top+(f.clientTop+y)*sy};
 };
 const hits=[];
 for(const fy of [.5,.25,.75])for(const fx of [.5,.25,.75]){
   let x=box.left+box.width*fx,y=box.top+box.height*fy,w=win,expected=el,ok=true;
   const trace=[];
   while(true){
     const actual=w.document.elementFromPoint(x,y);
     const match=!!actual&&(expected===el?el.contains(actual):actual===expected);
     trace.push({x,y,actual:actual?.tagName||null,id:actual?.id||null,expected:expected.id||expected.tagName,match});
     if(!match){ok=false;break;}
     if(w===w.top)break;
     const f=w.frameElement,p=project(w,x,y);
     x=p.x;y=p.y;expected=f;w=w.parent;
   }
   if(ok)return {x,y,trace};
   hits.push(trace);
 }
 return {error:'No exposed pointer hit',hits};
}"""
SCROLL="""(el,offset)=>{
 el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
 let w=el.ownerDocument.defaultView,r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
 while(w!==w.top){
   const f=w.frameElement,p=w.parent,fr=f.getBoundingClientRect(),sx=fr.width/f.offsetWidth,sy=fr.height/f.offsetHeight;
   const x0=fr.left+(f.clientLeft+x)*sx,y0=fr.top+(f.clientTop+y)*sy;
   const oldX=p.scrollX,oldY=p.scrollY;
   p.scrollBy({left:x0-p.innerWidth/2,top:y0-p.innerHeight/2+offset,behavior:'instant'});
   x=x0-(p.scrollX-oldX);y=y0-(p.scrollY-oldY);w=p;
 }
}"""
def real_pointer(page,locator):
 locator.scroll_into_view_if_needed()
 locator.evaluate("""el=>{
  const w=el.ownerDocument.defaultView;
  w.__icareTrustedClick=null;
  w.addEventListener('click',e=>{
   w.__icareTrustedClick={trusted:e.isTrusted,target:e.target.closest?.('button,a')?.id||null,inside:el.contains(e.target)};
  },{capture:true,once:true});
 }""")
 result=locator.evaluate(HIT,0)
 if 'error' in result:
  for offset in [0,-96,96,-192,192]:
   locator.evaluate(SCROLL,offset)
   page.wait_for_timeout(120)
   result=locator.evaluate(HIT,offset)
   if 'error' not in result:break
 print('NATIVE_POINTER_GEOMETRY',result,flush=True)
 assert 'error' not in result,result
 page.mouse.click(result['x'],result['y'])
 delivered=locator.evaluate("el=>el.ownerDocument.defaultView.__icareTrustedClick")
 print('NATIVE_POINTER_DELIVERY',delivered,flush=True)
 assert delivered and delivered['trusted'] and delivered['inside'],delivered
server=subprocess.Popen(['node','integration/coach-emulator/serve.mjs'])
try:
 for _ in range(50):
  try:
   with urlopen(base,timeout=1):break
  except OSError:time.sleep(.2)
 else:raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome',headless=True,chromium_sandbox=True)
  pages=[]
  for width in [1440,390,768]:
   c=b.new_context(viewport={'width':width,'height':1000},bypass_csp=False,service_workers='block')
   c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base,'http://127.0.0.1:9099/','http://127.0.0.1:8080/')) else r.abort())
   pages.append(c.new_page())
  a,d,denied=pages
  def login(page,email):
   page.goto(base)
   page.locator('#login [name=email]').fill(email)
   page.locator('#login [name=password]').fill('DemoOnly-123456')
   page.locator('#login button').click()
  login(denied,'client@example.test')
  expect(denied.locator('#status')).to_have_text('Coach access denied',timeout=30000)
  expect(denied.locator('#workspace')).to_be_hidden()
  for page in [a,d]:
   login(page,'coach@example.test')
   expect(page.locator('#status')).to_have_text('Saved records confirmed',timeout=30000)
  a.locator('#openApproved').click()
  approved=a.frame_locator('#approvedFrame')
  expect(approved.locator('#route')).to_be_visible(timeout=30000)
  # Wait for snapshot handshake before opening the approved module.
  approved.locator('body').evaluate("""e=>new Promise((resolve,reject)=>{const w=e.ownerDocument.defaultView;let n=0;const timer=w.setInterval(()=>{if(w.__icareConfirmedSynthetic){w.clearInterval(timer);resolve(true)}else if(++n>100){w.clearInterval(timer);reject(Error('Snapshot handshake unavailable'))}},100)})""")
  approved.locator('#route').select_option('clients')
  locked=approved.frame_locator('#stage iframe').frame_locator('#mod')
  expect(locked.locator('body')).to_have_attribute('data-icare-confirmed','true',timeout=30000)
  expect(locked.locator('.contacts-directory .ws-client-link[data-client-link=a]')).to_contain_text('Synthetic A')
  a.locator('[name=phone]').fill('555-0199')
  a.locator('form[data-record=a] button').click()
  expect(a.locator('#status')).to_have_text('Saved and confirmed',timeout=30000)
  expect(d.locator('[name=phone]')).to_have_value('555-0199',timeout=30000)
  expect(locked.locator('body')).to_contain_text('555-0199',timeout=30000)
  d.locator('[name=phone]').fill('555-0188')
  a.locator('[name=phone]').fill('555-0177')
  a.locator('form[data-record=a] button').click()
  expect(a.locator('#status')).to_have_text('Saved and confirmed',timeout=30000)
  expect(d.locator('#status')).to_contain_text('New saved revision',timeout=30000)
  d.locator('form[data-record=a] button').click()
  expect(d.locator('#status')).to_contain_text('Conflict',timeout=30000)
  d.locator('#refresh').click()
  expect(d.locator('[name=phone]')).to_have_value('555-0177',timeout=30000)
  # Native Proposal F form, not the separate outer test editor. A real
  # pointer click must open the original modal and commit through Firestore.
  locked.locator('.contacts-directory .ws-client-link[data-client-link=a]').click()
  expect(locked.locator('.ws-content')).to_be_visible(timeout=30000)
  # Native profile: only email and phone are writable; no photo/consent or identity changes.
  real_pointer(a,locked.locator('.ws-actions button[data-action="edit:clients:a"]'))
  expect(locked.locator('#editorDialog')).to_be_visible(timeout=10000)
  expect(locked.locator('body')).to_have_attribute('data-icare-native-save','ready')
  expect(locked.locator('#editorForm [name=name]')).to_be_disabled()
  expect(locked.locator('#editorForm [name=photoConsent]')).to_be_disabled()
  expect(locked.locator('#editorDelete')).to_be_disabled()
  locked.locator('#editorForm [name=phone]').fill('555-0166')
  real_pointer(a,locked.locator('#editorSave'))
  expect(locked.locator('body')).to_have_attribute('data-icare-native-save','saved',timeout=30000)
  expect(locked.locator('#editorDialog')).to_be_hidden()
  expect(d.locator('[name=phone]')).to_have_value('555-0166',timeout=30000)
  locked.locator('button[data-action="wsModule:notes"]').click()
  locked.locator('.ws-content button[data-action="new:notes"]').click()
  try:
   expect(locked.locator('#editorDialog')).to_be_visible(timeout=10000)
   expect(locked.locator('body')).to_have_attribute('data-icare-native-save','ready',timeout=10000)
  except Exception:
   print('NATIVE_EDITOR_DIAGNOSTIC',locked.locator('body').evaluate("""e=>({save:e.dataset.icareNativeSave||null,dialogOpen:!!e.ownerDocument.getElementById('editorDialog')?.open,referenceEditor:typeof e.ownerDocument.defaultView.showEditor,revisionPresent:!!e.ownerDocument.defaultView.parent.parent.__icareConfirmedRevision})"""),flush=True)
   raise
  locked.locator('#editorForm [name=title]').fill('Native Proposal F synthetic note')
  locked.locator('#editorForm [name=body]').fill('Committed from the original editor')
  real_pointer(a,locked.locator('#editorSave'))
  try:
   expect(locked.locator('body')).to_have_attribute('data-icare-native-save','saved',timeout=15000)
  except Exception:
   print('NATIVE_SAVE_DIAGNOSTIC',locked.locator('body').evaluate("""e=>({status:e.dataset.icareNativeSave||null,dialogOpen:!!e.ownerDocument.getElementById('editorDialog')?.open,invalid:[...e.ownerDocument.querySelectorAll('#editorForm :invalid')].map(x=>x.name||x.id),saveType:e.ownerDocument.getElementById('editorSave')?.type})"""),'OUTER_STATUS',a.locator('#status').inner_text(),flush=True)
   raise
  expect(locked.locator('#editorDialog')).to_be_hidden()
  d.locator('#module').select_option('notes')
  expect(d.get_by_role('heading',name='Native Proposal F synthetic note')).to_be_visible(timeout=30000)
  # Exercise additional native create paths from the same approved workspace.
  # Every save must be reflected in the independent authenticated coach session.
  def native_create(module,fields):
   real_pointer(a,locked.locator('.ws-actions button[data-action="new:'+module+'"]'))
   expect(locked.locator('#editorDialog')).to_be_visible(timeout=10000)
   expect(locked.locator('body')).to_have_attribute('data-icare-native-save','ready')
   for key,value in fields.items():
    inp=locked.locator('#editorForm [name='+key+']')
    if inp.evaluate('el=>el.tagName')=='SELECT':inp.select_option(value)
    else:inp.fill(value)
   real_pointer(a,locked.locator('#editorSave'))
   expect(locked.locator('body')).to_have_attribute('data-icare-native-save','saved',timeout=30000)
   expect(locked.locator('#editorDialog')).to_be_hidden()
  native_create('events',{'title':'Native synthetic appointment','date':'2026-01-05','time':'10:00','type':'Consultation','status':'Scheduled','details':'Native confirmed'})
  d.locator('#module').select_option('events')
  expect(d.get_by_role('heading',name='Native synthetic appointment')).to_be_visible(timeout=30000)
  native_create('progress',{'date':'2026-01-05','week':'1','weight':'75.2','weightUnit':'kg','review':'Native confirmed progress'})
  d.locator('#module').select_option('progress')
  expect(d.locator('[name=review]').last).to_have_value('Native confirmed progress',timeout=30000)
  native_create('forms',{'title':'Native synthetic form','date':'2026-01-05','type':'Weekly check-in','status':'Pending','summary':'Native confirmed form'})
  d.locator('#module').select_option('forms')
  expect(d.get_by_role('heading',name='Native synthetic form')).to_be_visible(timeout=30000)
  # Attach to the existing native note, then verify independent-session visibility.
  d.locator('#module').select_option('notes')
  native_id=d.locator('form').filter(has=d.get_by_role('heading',name='Native Proposal F synthetic note',exact=True)).get_attribute('data-record')
  assert native_id and native_id!='new'
  locked.locator('button[data-action="wsModule:notes"]').click()
  real_pointer(a,locked.locator('button[data-action="edit:notes:'+native_id+'"]').first)
  expect(locked.locator('#editorDialog')).to_be_visible(timeout=10000)
  expect(locked.locator('body')).to_have_attribute('data-icare-native-save','ready')
  locked.locator('#wsFiles').set_input_files({'name':'native-note.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4 synthetic native'})
  real_pointer(a,locked.locator('#editorSave'))
  expect(locked.locator('body')).to_have_attribute('data-icare-native-save','saved',timeout=30000)
  expect(locked.locator('#editorDialog')).to_be_hidden()
  d.locator('#module').select_option('resources')
  expect(d.get_by_role('heading',name='native-note.pdf')).to_be_visible(timeout=30000)
  d.locator('#client').select_option('b')
  expect(d.get_by_role('heading',name='native-note.pdf')).to_have_count(0)
  d.locator('#client').select_option('a')
  # Keep the existing outer editor and attachment regression checks.
  a.locator('#module').select_option('notes')
  form=a.locator('form[data-record=new]')
  form.locator('[name=title]').fill('Browser saved synthetic note')
  form.locator('[name=body]').fill('Saved through authenticated coach UI')
  form.locator('[name=category]').fill('General')
  form.locator('button').click()
  expect(a.locator('#status')).to_have_text('Saved and confirmed',timeout=30000)
  d.locator('#module').select_option('notes')
  expect(d.get_by_role('heading',name='Browser saved synthetic note')).to_be_visible(timeout=30000)
  a.locator('#module').select_option('resources')
  attach=a.locator('form').filter(has_text='Attach to Browser saved synthetic note')
  attach.locator('input').set_input_files({'name':'browser-test.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4 synthetic'})
  attach.locator('button').click()
  expect(a.locator('#status')).to_have_text('Saved and confirmed',timeout=30000)
  d.locator('#module').select_option('resources')
  expect(d.get_by_role('heading',name='browser-test.pdf')).to_be_visible(timeout=30000)
  d.locator('#client').select_option('b')
  expect(d.get_by_role('heading',name='browser-test.pdf')).to_have_count(0)
  d.locator('#themeToggle').click()
  expect(d.locator('html')).to_have_attribute('data-mode','dark')
  d.locator('#logout').click()
  expect(d.locator('#workspace')).to_be_hidden()
  expect(d.locator('#view')).to_be_empty()
  a.locator('#logout').click()
  expect(a.locator('#approvedFrame')).to_be_hidden()
  expect(a.locator('#approvedFrame')).not_to_have_attribute('src','/approved-coach.html')
  b.close()
  print('PASS authenticated coach UI, committed edits, second session, stale draft conflict, attachments, cross-client view isolation, sign out',flush=True)
finally:
 server.terminate()
 try:server.wait(timeout=5)
 except subprocess.TimeoutExpired:server.kill();server.wait()
