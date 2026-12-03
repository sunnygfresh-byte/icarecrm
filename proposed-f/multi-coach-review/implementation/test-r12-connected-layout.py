import json
import os
import sys
from pathlib import Path
from playwright.sync_api import expect,sync_playwright

users={row["role"]:row for row in json.load(sys.stdin)}
candidate=Path(os.environ["ICARE_R12_CANDIDATE"])
host="https://icare-beta-v4-multi.pages.dev"
failures=[]
with sync_playwright() as playwright:
    browser=playwright.webkit.launch()
    for role in ("coach","client"):
        page=browser.new_page(viewport={"width":1440,"height":1000})
        def bind(name,url=None):
            def handler(route):
                r=route.fetch()
                route.fulfill(response=r,body=(candidate/name).read_bytes())
            page.route(host+"/"+(url or name),handler)
        bind(role+".js")
        bind(role+".html",role)
        bind("harness.css")
        bind("scoped-coach.html" if role=="coach" else "approved-client.html")
        page.goto(host+"/"+role)
        page.locator("#login [name=email]").fill(users[role]["email"])
        page.locator("#login [name=password]").fill(users[role]["password"])
        page.locator("#login button").click()
        if role=="coach":
            page.locator("#target select").select_option("synthetic-client-1",timeout=25000)
            page.locator("#target button").click()
            page.locator("#openScopedCoach").click(timeout=25000)
        frame=page.frame_locator("#scopedCoach" if role=="coach" else "#approved")
        display=frame.frame_locator("#stage iframe")
        for width in (1440,1280,768,430,390,360):
            page.set_viewport_size({"width":width,"height":1000 if width>=768 else 844})
            for mode in ("light","dark"):
                frame.locator("#mode").select_option(mode)
                frame.locator("#route").select_option("clients")
                expect(display.locator("body")).to_be_visible(timeout=15000)
                metrics=display.locator("body").evaluate("""b=>({
                    viewport:b.ownerDocument.defaultView.innerWidth,
                    overflow:b.ownerDocument.documentElement.scrollWidth > b.ownerDocument.defaultView.innerWidth+1
                })""")
                top=page.evaluate("document.documentElement.scrollWidth > innerWidth+1")
                if top or metrics["overflow"] or not width-16<=metrics["viewport"]<=width:
                    failures.append((role,width,mode,metrics["viewport"],top,metrics["overflow"]))
        page.close()
print(f"Connected WebKit layout checks: {24-len(failures)}/24 with responsive inner viewport and no overflow")
for failure in failures:
    print("FAIL",*failure)
sys.exit(bool(failures))

