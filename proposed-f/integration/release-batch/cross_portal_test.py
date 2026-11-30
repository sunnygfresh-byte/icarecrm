"""Two real emulator browser sessions: coach control harness and native Proposal F client.
Not a production or native coach parity claim."""
import os,json,subprocess,time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect
assert os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")=="127.0.0.1:9099"
assert os.environ.get("FIRESTORE_EMULATOR_HOST")=="127.0.0.1:8080"
COACH="http://127.0.0.1:4174/"
CLIENT="http://127.0.0.1:4176/"
servers=[]
try:
    for base,script in [(COACH,"sync/serve.mjs"),(CLIENT,"integration/client-emulator/serve.mjs")]:
        server=subprocess.Popen(["node",script])
        servers.append(server)
        for _ in range(80):
            if server.poll() is not None: raise RuntimeError("Server exited")
            try:
                with urlopen(base,timeout=1) as response:
                    if response.status==200: break
            except OSError: time.sleep(.25)
        else: raise RuntimeError("Server unavailable")
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",headless=True,chromium_sandbox=True)
        try:
            contexts=[browser.new_context(viewport={"width":1600,"height":1100},bypass_csp=False,service_workers="block") for _ in range(3)]
            for ctx in contexts:
                ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith((COACH,CLIENT,"http://127.0.0.1:9099/","http://127.0.0.1:8080/")) else route.abort())
            coach,a,b=[ctx.new_page() for ctx in contexts]
            def login(page,url,email):
                page.goto(url)
                page.locator("#login [name=email]").fill(email)
                page.locator("#login [name=password]").fill("DemoOnly-123456")
                page.locator("#login button").click()
            def portal(page): return page.frame_locator("#approved").frame_locator("#stage iframe").frame_locator("#mod")
            def go(page,route,module):
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
                page.frame_locator("#approved").locator("#route").select_option(route)
                expect(portal(page).locator("body")).to_have_attribute("data-icare-module",module,timeout=30000)
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
            def form(page,kind): return portal(page).locator('form[data-icare-submit="'+kind+'"]')
            def after_messaging_change(page):
                # The controller fails closed and reauthenticates after the
                # server-confirmed communication document changes. The native
                # bridge discards the old iframe and starts at the profile.
                # Wait for that new route, not the old Messages document.
                expect(page.frame_locator("#approved").locator("#route")).to_have_value("clients",timeout=30000)
                expect(portal(page).locator("body")).to_have_attribute("data-icare-module","profile",timeout=30000)
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
                go(page,"messages","messages")
            def coach_row(kind,needle):
                deadline=time.monotonic()+30
                while time.monotonic()<deadline:
                    try:
                        records=json.loads(coach.locator("#rows").inner_text(timeout=1000)).get(kind,[])
                        for record in records:
                            if needle in json.dumps(record,ensure_ascii=False):return record
                    except (ValueError,TypeError): pass
                    time.sleep(.1)
                raise AssertionError("Coach did not receive "+kind+": "+needle)
            login(coach,COACH,"coach@example.test")
            expect(coach.locator("#identity")).to_contain_text("coach · demo-coach",timeout=30000)
            coach.locator("#target [name=cid]").fill("demo-a")
            coach.locator("#target button").click()
            coach_row("profile","Synthetic demo-a")
            for page,email in [(a,"client-a@example.test"),(b,"client-b@example.test")]:
                login(page,CLIENT,email)
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
            go(a,"forms","checkin")
            f=form(a,"submitCheckin")
            f.locator("[name=energy]").fill("8")
            f.locator("[name=reflection]").fill("Cross-portal synthetic check-in A")
            f.locator("[name=pain]").fill("")
            f.locator("button").click()
            checkin=coach_row("checkins","Cross-portal synthetic check-in A")
            coach.locator("#review [name=checkinId]").fill(checkin["id"])
            coach.locator("#review [name=response]").fill("Cross-portal coach feedback A")
            coach.locator("#review button").click()
            expect(portal(a).locator("main")).to_contain_text("Cross-portal coach feedback A",timeout=30000)
            go(b,"forms","checkin")
            expect(portal(b).locator("main")).not_to_contain_text("Cross-portal coach feedback A")
            go(a,"messages","messages")
            expect(form(a,"send")).to_have_count(0)
            coach.locator("#permissions [name=read]").check()
            coach.locator("#permissions [name=send]").check()
            coach.locator("#permissions button").click()
            after_messaging_change(a)
            expect(form(a,"send")).to_be_visible(timeout=30000)
            coach.locator("#message [name=text]").fill("Cross-portal private coach note A")
            coach.locator("#message button").click()
            expect(portal(a).locator("main")).to_contain_text("Cross-portal private coach note A",timeout=30000)
            f=form(a,"send")
            f.locator("[name=text]").fill("Cross-portal client reply A")
            f.locator("button").click()
            coach_row("messages","Cross-portal client reply A")
            go(b,"messages","messages")
            expect(form(b,"send")).to_have_count(0)
            expect(portal(b).locator("main")).not_to_contain_text("Cross-portal private coach note A")
            coach.locator("#permissions [name=read]").uncheck()
            coach.locator("#permissions [name=send]").uncheck()
            coach.locator("#permissions button").click()
            after_messaging_change(a)
            expect(portal(a).locator("main")).to_contain_text("Messaging is not enabled.",timeout=30000)
            expect(form(a,"send")).to_have_count(0,timeout=30000)
            expect(portal(a).locator("main")).not_to_contain_text("Cross-portal private coach note A",timeout=30000)
            a.locator("#signout").click()
            expect(a.locator("#approved")).to_be_hidden()
            expect(b.locator("#approved")).to_be_visible()
            print("PASS: native client and coach harness cross-portal check-in/review, two-way messages, revocation, account separation and sign-out.")
        finally: browser.close()
finally:
    for server in reversed(servers):
        server.terminate()
        try: server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()
