"""Actual Chromium/WebKit DOM motion checks. No external network or real data."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
source=(Path(__file__).parent/"r12-dashboard-motion-ui.js").read_text()
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  b=getattr(p,engine).launch()
  page=b.new_page()
  page.route("**/*",lambda r:r.abort())
  page.set_content('<main></main>')
  page.add_script_tag(content=source)
  page.evaluate("""()=>{window.__icareOwnProfile=()=>({clientId:'a'});window.render=(v,cid='a')=>{const root=document.querySelector('main');root.innerHTML='<span data-r12-motion-count="program">'+v+'%</span><svg data-r12-motion-gauge="program" viewBox="0 0 100 100"><circle data-r12-motion-arc cx="50" cy="50" r="20" fill="none" stroke="red" stroke-dasharray="'+v+' 125"/></svg><span data-r12-motion-bar="progress" style="display:block;width:'+v+'%"></span><svg viewBox="0 0 100 100"><path d="M1 1L10 10V20H1Z"/><path class="r12-strength-line" d="M1 1L10 '+v+'"/></svg>';r12DashboardMotion(root,'client',cid);};render(44);}""")
  expect(page.locator("[data-r12-motion-count]")).to_have_attribute("data-r12-motion-final","44%")
  assert page.locator("[data-r12-motion-arc]").evaluate("e=>e.getAnimations().length")>0
  assert page.locator(".r12-strength-line").evaluate("e=>e.getAnimations().length")>0
  expect(page.locator("[data-r12-motion-count]")).to_have_text("44%")
  page.wait_for_function("()=>!document.querySelector('[data-r12-motion-count]').hasAttribute('data-r12-motion-final')")
  page.evaluate("()=>render(44)")
  assert page.locator("[data-r12-motion-arc]").evaluate("e=>e.getAnimations().length")==0
  assert page.locator("[data-r12-motion-count]").get_attribute("data-r12-motion-final") is None
  page.evaluate("()=>render(32)")
  expect(page.locator("[data-r12-motion-count]")).to_have_attribute("data-r12-motion-final","32%")
  expect(page.locator("[data-r12-motion-count]")).to_have_text("32%")
  page.evaluate("()=>render(80,'b')")
  assert page.locator("[data-r12-motion-count]").get_attribute("data-r12-motion-final") is None
  assert page.locator("[data-r12-motion-arc]").evaluate("e=>e.getAnimations().length")==0
  page.emulate_media(reduced_motion="reduce")
  page.evaluate("()=>render(70,'b')")
  expect(page.locator("[data-r12-motion-count]")).to_have_text("70%")
  assert page.locator("[data-r12-motion-arc]").evaluate("e=>e.getAnimations().length")==0
  page.close();b.close()
  print("PASS",engine,"actual gauge, number, bar and strength motion; duplicate, switch, reduced motion",flush=True)
