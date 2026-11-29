from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1600,'height':1100});page.set_default_timeout(9000); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(Path(sys.argv[1]).read_text(),wait_until='domcontentloaded')
 def mod(role,route):
  page.select_option('#role',role);page.select_option('#route',route)
  return page.frame_locator('iframe').frame_locator('#mod')
 c=mod('coach','messages'); c.locator('#r12-message').wait_for(); c.locator('#r12-message textarea').fill('Coach synthetic reply');c.locator('#r12-message button').click(); c.get_by_text('Coach synthetic reply',exact=True).wait_for();c.locator('#r12-task input[name=title]').fill('Demo reminder');c.locator('#r12-task input[name=due]').fill('2026-12-01');c.locator('#r12-task button').click();c.get_by_text('Demo reminder',exact=True).wait_for();c.locator('[data-r12-task]').click();c.get_by_text('2026-12-01 · Completed').wait_for();print('PASS dedicated coach tasks and messaging',flush=True)
 c=mod('client','messages');c.get_by_text('Coach synthetic reply',exact=True).wait_for();c.locator('textarea[name=message]').fill('Client synthetic reply');c.locator('form[data-form=message] button').click();c.get_by_text('Client synthetic reply',exact=True).wait_for();c=mod('coach','messages');c.get_by_text('Client synthetic reply',exact=True).wait_for();c.get_by_text('Demo reminder',exact=True).wait_for();print('PASS two-way message continuity across role switches',flush=True)
 c=mod('client','forms');c.locator('textarea[name=reflection]').fill('Synthetic weekly check-in');c.locator('form[data-form=checkin] button').click();c=mod('coach','forms');c.locator('#r12-checkin').get_by_text('Synthetic weekly check-in',exact=True).wait_for();c.locator('[data-r12-review]').click();c.locator('#r12-checkin').get_by_text('Reviewed',exact=True).wait_for();print('PASS client check-in and coach review',flush=True)
 c=mod('client','progress');c.locator('input[name=weight]').fill('77.2');c.locator('form[data-form=weight] button').click();c=mod('coach','progress');c.locator('#r12-progress').get_by_text('Weight: 77.2 kg',exact=False).wait_for();print('PASS client progress appears in coach reports',flush=True)
 c=mod('coach','training');c.locator('#r12-programs').wait_for();c.locator('#r12-programs').get_by_text('Alex Morgan',exact=True).wait_for();c.locator('#r12-programs').get_by_role('button',name='Open training').first.click();c.locator('.ws-content').wait_for();print('PASS Programs opens actual client training workspace',flush=True)
 c=mod('coach','messages');page.select_option('#mode','dark');c.locator('#r12-message').wait_for();c.get_by_text('Client synthetic reply',exact=True).wait_for();page.select_option('#device','390,844');c.locator('#r12-message').wait_for();c.get_by_text('Client synthetic reply',exact=True).wait_for();print('PASS state retained across theme/device change',flush=True)
 page.locator('#reset').click();c.locator('#r12-message').wait_for();assert c.get_by_text('Client synthetic reply',exact=True).count()==0;print('PASS reset clears synthetic state',flush=True)
 assert not errors,errors
 b.close()
