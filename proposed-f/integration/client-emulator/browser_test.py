"""Real isolated portal regression; only synthetic emulator accounts and data."""
import os
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
BASE="http://127.0.0.1:4176/"
assert os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")=="127.0.0.1:9099"
assert os.environ.get("FIRESTORE_EMULATOR_HOST")=="127.0.0.1:8080"
def fixture(command):
    subprocess.run(["node","integration/client-emulator/batch-fixture.mjs",command],check=True)
fixture("prepare")
server=subprocess.Popen(["node","integration/client-emulator/serve.mjs"])
try:
    for _ in range(80):
        if server.poll() is not None: raise RuntimeError("Portal server exited")
        try:
            with urlopen(BASE,timeout=1) as response:
                if response.status==200: break
        except OSError: time.sleep(.25)
    else: raise RuntimeError("Portal unavailable")
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",headless=True,chromium_sandbox=True)
        try:
            contexts=[browser.new_context(viewport={"width":1600,"height":1100},bypass_csp=False,service_workers="block") for _ in range(2)]
            for context in contexts:
                context.route("**/*",lambda route:route.continue_() if route.request.url.startswith((BASE,"http://127.0.0.1:9099/","http://127.0.0.1:8080/")) else route.abort())
            a,b=[c.new_page() for c in contexts]
            def shell(page): return page.frame_locator("#approved")
            def portal(page): return shell(page).frame_locator("#stage iframe").frame_locator("#mod")
            def login(page,email):
                page.goto(BASE)
                expect(page.locator("#approved")).to_be_hidden()
                page.locator("#login [name=email]").fill(email)
                page.locator("#login [name=password]").fill("DemoOnly-123456")
                page.locator("#login button").click()
                expect(page.locator("#status")).to_have_text("Client verified",timeout=30000)
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
            def ready(page,own,module):
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
                expect(portal(page).locator("body")).to_have_attribute("data-icare-profile",own,timeout=30000)
                expect(portal(page).locator("body")).to_have_attribute("data-icare-module",module,timeout=30000)
            def route(page,own,key,module):
                shell(page).locator("#route").select_option(key)
                ready(page,own,module)
                return portal(page)
            def profile(page,own,foreign):
                ready(page,own,"profile")
                v=portal(page)
                expect(v.locator("input[name=displayName]")).to_have_value("Synthetic "+own)
                expect(v.locator("input[name=displayName]")).to_have_attribute("readonly","")
                expect(v.locator("input[value='Synthetic "+foreign+"']")).to_have_count(0)
                expect(v.locator("input[name=program]")).to_have_value("Foundation")
                expect(v.locator("input[name=startDate]")).to_have_value("2026-12-01")
                expect(shell(page).locator("#role")).to_be_disabled()
                expect(shell(page).locator("#view")).to_be_disabled()
            def form(page,kind):
                f=portal(page).locator("form[data-icare-submit='"+kind+"']")
                expect(f).to_be_visible(timeout=30000)
                return f
            def submit(page,kind,values):
                f=form(page,kind)
                for name,value in values.items(): f.locator("[name='"+name+"']").fill(str(value))
                f.locator("button[type=submit]").click()
                expect(page.locator("#status")).to_have_text("Saved and confirmed",timeout=30000)
            def contains(page,text):
                expect(portal(page).locator("body")).to_contain_text(text,timeout=30000)
            def excludes(page,text):
                expect(portal(page).locator("body")).not_to_contain_text(text)
            login(a,"client-a@example.test")
            login(b,"client-b@example.test")
            for mode in ["light","dark"]:
                for device in ["1440,1080","768,1024","390,844"]:
                    for page,own,foreign in [(a,"demo-a","demo-b"),(b,"demo-b","demo-a")]:
                        shell(page).locator("#mode").select_option(mode)
                        shell(page).locator("#device").select_option(device)
                        profile(page,own,foreign)
            for page,own in [(a,"demo-a"),(b,"demo-b")]:
                shell(page).locator("#device").select_option("1440,1080")
                ready(page,own,"profile")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            submit(a,"editContact",{"phone":"555-0100","goal":"Unique goal A"})
            expect(portal(a).locator("[name=goal]")).to_have_value("Unique goal A",timeout=30000)
            excludes(b,"Unique goal A")
            for page,own,letter,other in [(a,"demo-a","A","B"),(b,"demo-b","B","A")]:
                route(page,own,"calendar","calendar")
                contains(page,"Appointment "+letter+" only")
                excludes(page,"Appointment "+other+" only")
                route(page,own,"training","train")
                contains(page,"Workout "+letter+" only")
                excludes(page,"Workout "+other+" only")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            submit(a,"logTraining",{"reps":8,"weightKg":29.5,"rpe":7})
            contains(a,"29.5 kg")
            excludes(b,"29.5 kg")
            route(a,"demo-a","progress","progress")
            route(b,"demo-b","progress","progress")
            submit(a,"recordWeight",{"weightKg":77.2})
            contains(a,"77.2 kg")
            excludes(b,"77.2 kg")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            route(a,"demo-a","forms","checkin")
            route(b,"demo-b","forms","checkin")
            submit(a,"submitCheckin",{"energy":8,"reflection":"Unique reflection A","pain":""})
            contains(a,"Unique reflection A")
            excludes(b,"Unique reflection A")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            route(a,"demo-a","messages","messages")
            route(b,"demo-b","messages","messages")
            contains(a,"Private synthetic coach note A")
            excludes(b,"Private synthetic coach note A")
            submit(a,"send",{"text":"Unique message A"})
            contains(a,"Unique message A")
            excludes(b,"Unique message A")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            route(a,"demo-a","photos","photos")
            route(b,"demo-b","photos","photos")
            for action,name,mime,buf in [
                ("uploadPhoto","private-a.jpg","image/jpeg",bytes([255,216,255,217])),
                ("uploadDocument","private-a.pdf","application/pdf",b"%PDF-1.4 synthetic")]:
                f=form(a,action)
                f.locator("input[type=file]").set_input_files({"name":name,"mimeType":mime,"buffer":buf})
                f.locator("button[type=submit]").click()
                expect(a.locator("#status")).to_have_text("Saved and confirmed",timeout=30000)
                contains(a,name)
                excludes(b,name)
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            route(a,"demo-a","nutrition","nutrition")
            expect(form(a,"logNutrition")).to_be_visible()
            route(b,"demo-b","nutrition","nutrition")
            expect(portal(b).locator("form[data-icare-submit]")).to_have_count(0)
            fixture("revoke")
            # A clean new session must enforce updated permissions, even if revocation interrupted the prior one.
            login(a,"client-a@example.test")
            route(a,"demo-a","calendar","calendar")
            excludes(a,"Appointment A only")
            route(a,"demo-a","messages","messages")
            excludes(a,"Unique message A")
            expect(portal(a).locator("form[data-icare-submit]")).to_have_count(0)
            route(a,"demo-a","photos","photos")
            excludes(a,"private-a.jpg")
            excludes(a,"private-a.pdf")
            expect(portal(a).locator("form[data-icare-submit]")).to_have_count(0)
            fixture("suspend")
            expect(a.locator("#approved")).to_be_hidden(timeout=30000)
            expect(a.locator("#approved")).not_to_have_attribute("src","/approved-client.html")
            route(b,"demo-b","clients","profile")
            profile(b,"demo-b","demo-a")
            b.locator("#signout").click()
            expect(b.locator("#approved")).to_be_hidden()
            login(b,"client-b@example.test")
            profile(b,"demo-b","demo-a")
            print("PASS: scoped native module surfaces, independent accounts, allowed writes, cross-account denials, consent and permission revocation, suspension and profile layout matrix.")
        finally: browser.close()
finally:
    server.terminate()
    try: server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
