"""Local synthetic accounts only; exercise the actual locked native client profile."""
import os
from pathlib import Path
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[3]
URL='http://127.0.0.1:4176/'
assert os.environ.get('FIRESTORE_EMULATOR_HOST')=='127.0.0.1:8080'
assert os.environ.get('FIREBASE_AUTH_EMULATOR_HOST')=='127.0.0.1:9099'
server=subprocess.Popen(['node',str(Path(__file__).with_name('serve.mjs'))],cwd=ROOT)
try:
 for _ in range(100):
  if server.poll() is not None: raise RuntimeError('Review server exited')
  try:
   with urllib.request.urlopen(URL,timeout=1) as r:
    if r.status==200:break
  except OSError:time.sleep(.2)
 else:raise RuntimeError('Review server unavailable')
 def login(page,client):
  page.locator('#login input[name=email]').fill(f'client-{client}@example.test')
  page.locator('#login input[name=password]').fill('DemoOnly-123456')
  page.locator('#login button').click()
  expect(page.locator('#status')).to_have_text('Verified read-only profile',timeout=30000)
 def native(page,client):
  shell=page.frame_locator('#approved')
  expect(shell.locator('body')).to_have_attribute('data-icare-ready','demo-'+client,timeout=45000)
  app=shell.frame_locator('#stage iframe')
  expect(app.locator('body')).to_have_class(__import__('re').compile(r'\bgrid8\b'))
  f=app.frame_locator('#mod')
  expect(f.locator('body')).to_have_attribute('data-icare-profile','demo-'+client)
  expect(f.locator('input[name=name]')).to_have_value('Synthetic demo-'+client)
  expect(f.locator('input[name=email]')).to_have_value(f'client-{client}@example.test')
  expect(f.locator('input[name=name]')).not_to_be_editable()
  expect(f.locator('input[name=email]')).not_to_be_editable()
  expect(f.get_by_role('button',name='Save profile')).to_be_disabled()
  expect(f.locator('input[name=name]')).to_be_visible()
  other='b' if client=='a' else 'a'
  assert f'Synthetic demo-{other}' not in f.locator('body').inner_text()
  assert 'Alex Morgan' not in f.locator('body').inner_text()
  assert f.locator('input[name=name]').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
  return shell
 def context(browser):
  c=browser.new_context(viewport={'width':1600,'height':1200},bypass_csp=False,service_workers='block')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((URL,'http://127.0.0.1:9099/','http://127.0.0.1:8080/')) else r.abort())
  return c
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='chrome',headless=True,chromium_sandbox=True)
  try:
   a,b=context(browser),context(browser)
   pa,pb=a.new_page(),b.new_page()
   for page in (pa,pb):
    page.set_default_timeout(30000)
    page.goto(URL)
    expect(page.locator('#approved')).to_be_hidden()
   login(pa,'a');login(pb,'b')
   for page,client in [(pa,'a'),(pb,'b')]:
    shell=native(page,client)
    expect(shell.locator('#role')).to_be_disabled()
    expect(shell.locator('#route')).to_be_disabled()
    for mode in ['light','dark']:
     shell.locator('#mode').select_option(mode)
     for device in ['1440,1080','768,1024','390,844']:
      shell.locator('#device').select_option(device)
      native(page,client)
      print('PASS native profile',client,mode,device,flush=True)
   # In the other independent browser, revocation must not remove B's data.
   # The admin SDK is explicitly directed to the synthetic emulator only.
   revoke="""import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Local only');
const db=getFirestore(initializeApp({projectId:'demo-icare-v4'}));
await db.doc('clients/demo-a/permissions/current').update({viewProfile:false});
await db.terminate();"""
   subprocess.run(['node','--input-type=module','-e',revoke],cwd=ROOT/'proposed-f',check=True,timeout=30)
   expect(pa.locator('#approved')).to_be_hidden(timeout=30000)
   assert pa.locator('#approved').get_attribute('src') is None
   native(pb,'b')
   pb.locator('#logout').click()
   expect(pb.locator('#approved')).to_be_hidden()
   assert pb.locator('#approved').get_attribute('src') is None
   print('PASS independent sessions, permission revocation, sign-out clearing',flush=True)
  finally:browser.close()
finally:
 server.terminate()
 try:server.wait(timeout=5)
 except subprocess.TimeoutExpired:server.kill();server.wait()
