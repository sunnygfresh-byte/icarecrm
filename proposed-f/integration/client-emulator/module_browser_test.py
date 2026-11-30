"""Consolidated native client module test. Fictional loopback accounts only."""
import os
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:4176/"
assert os.environ.get("FIREBASE_AUTH_EMULATOR_HOST") == "127.0.0.1:9099"
assert os.environ.get("FIRESTORE_EMULATOR_HOST") == "127.0.0.1:8080"
def fixture(mode):
    subprocess.run(["node","integration/client-emulator/seed-batch.mjs",mode],check=True)
fixture("seed")
server=subprocess.Popen(["node","integration/client-emulator/serve.mjs"])
try:
    for _ in range(80):
        if server.poll() is not None: raise RuntimeError("Local server exited")
        try:
            with urlopen(BASE,timeout=1) as r:
                if r.status==200: break
        except OSError: time.sleep(.25)
    else: raise RuntimeError("Local server unavailable")
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",headless=True,chromium_sandbox=True)
        try:
            contexts=[browser.new_context(viewport={"width":1600,"height":1100},bypass_csp=False,service_workers="block") for _ in range(2)]
            for context in contexts:
                context.route("**/*",lambda route:route.continue_() if route.request.url.startswith((BASE,"http://127.0.0.1:9099/","http://127.0.0.1:8080/")) else route.abort())
            a,b=[c.new_page() for c in contexts]
            def shell(p): return p.frame_locator("#approved")
            def portal(p): return shell(p).frame_locator("#stage iframe").frame_locator("#mod")
            def login(p,email):
                p.goto(BASE)
                p.locator("#login [name=email]").fill(email)
                p.locator("#login [name=password]").fill("DemoOnly-123456")
                p.locator("#login button").click()
                expect(p.locator("#approved")).to_be_visible(timeout=30000)
            def open_module(p,route,inner):
                expect(p.locator("#approved")).to_be_visible(timeout=30000)
                shell(p).locator("#route").select_option(route)
                expect(portal(p).locator("body")).to_have_attribute("data-icare-module",inner,timeout=30000)
                expect(p.locator("#approved")).to_be_visible(timeout=30000)
                return portal(p)
            def submit(p,kind,fields):
                form=portal(p).locator('form[data-icare-submit="'+kind+'"]')
                for name,value in fields.items():
                    loc=form.locator('[name="'+name+'"]')
                    if name=="workoutId": loc.select_option(value)
                    else: loc.fill(value)
                expect(form).to_be_visible(timeout=30000)
                form.locator("button[type=submit]").click()
                expect(p.locator("#status")).to_have_text("Saved and confirmed",timeout=30000)
            def body(p): return portal(p).locator("main")
            login(a,"client-a@example.test")
            login(b,"client-b@example.test")
            for page,own,foreign in [(a,"Alpha","Beta"),(b,"Beta","Alpha")]:
                for mode,device in [("light","1440,1080"),("dark","390,844"),("light","768,1024")]:
                    shell(page).locator("#mode").select_option(mode)
                    shell(page).locator("#device").select_option(device)
                    open_module(page,"calendar","calendar")
                    expect(body(page)).to_contain_text(own+" appointment")
                    expect(body(page)).not_to_contain_text(foreign+" appointment")
                    open_module(page,"training","train")
                    expect(body(page)).to_contain_text(own+" workout")
                    expect(body(page)).not_to_contain_text(foreign+" workout")
            shell(a).locator("#device").select_option("1440,1080")
            open_module(a,"clients","profile")
            submit(a,"editContact",{"phone":"555-0101","goal":"Alpha contact goal"})
            expect(portal(a).locator('form[data-icare-submit="editContact"] textarea[name="goal"]')).to_have_value("Alpha contact goal",timeout=30000)
            expect(portal(a).locator('form[data-icare-submit="editContact"] input[name="phone"]')).to_have_value("555-0101",timeout=30000)
            expect(a.locator("#status")).to_have_text("Saved and confirmed",timeout=30000)
            open_module(a,"training","train")
            submit(a,"logTraining",{"workoutId":"workout-1","reps":"9","weightKg":"26","rpe":"7"})
            expect(body(a)).to_contain_text("9 reps",timeout=30000)
            open_module(a,"progress","progress")
            submit(a,"recordWeight",{"weightKg":"78.5"})
            expect(body(a)).to_contain_text("78.5 kg",timeout=30000)
            open_module(a,"forms","checkin")
            submit(a,"submitCheckin",{"energy":"8","reflection":"Alpha check-in","pain":"No concerns"})
            expect(body(a)).to_contain_text("Alpha check-in",timeout=30000)
            open_module(a,"messages","messages")
            expect(body(a)).to_contain_text("Alpha private greeting")
            submit(a,"send",{"text":"Alpha private reply"})
            expect(body(a)).to_contain_text("Alpha private reply",timeout=30000)
            open_module(a,"photos","photos")
            for kind,name,mime,payload in [("uploadPhoto","alpha.jpg","image/jpeg",bytes([255,216,255,217])),("uploadDocument","alpha.pdf","application/pdf",b"%PDF-1.4 synthetic")]:
                form=portal(a).locator('form[data-icare-submit="'+kind+'"]')
                form.locator("input[type=file]").set_input_files({"name":name,"mimeType":mime,"buffer":payload})
                form.locator("button").click()
                expect(body(a)).to_contain_text(name,timeout=30000)
            fixture("verify")
            for route,key,forbidden in [("clients","profile","Alpha contact goal"),("training","train","9 reps"),("progress","progress","78.5 kg"),("forms","checkin","Alpha check-in"),("messages","messages","Alpha private reply"),("photos","photos","alpha.jpg")]:
                open_module(b,route,key)
                expect(body(b)).not_to_contain_text(forbidden)
                if route=="clients":
                    expect(portal(b).locator('textarea[name="goal"]')).not_to_have_value("Alpha contact goal")
                    expect(portal(b).locator('input[name="phone"]')).not_to_have_value("555-0101")
            expect(portal(b).locator("form[data-icare-submit=uploadPhoto]")).to_have_count(0)
            expect(portal(b).locator("form[data-icare-submit=uploadDocument]")).to_have_count(0)
            open_module(b,"messages","messages")
            expect(portal(b).locator("form[data-icare-submit=send]")).to_have_count(0)
            fixture("revoke")
            open_module(a,"photos","photos")
            expect(portal(a).locator("form[data-icare-submit=uploadPhoto]")).to_have_count(0,timeout=30000)
            expect(body(a)).not_to_contain_text("alpha.jpg",timeout=30000)
            open_module(a,"messages","messages")
            expect(portal(a).locator("form[data-icare-submit=send]")).to_have_count(0,timeout=30000)
            expect(body(a)).not_to_contain_text("Alpha private greeting",timeout=30000)
            open_module(a,"calendar","calendar")
            expect(body(a)).not_to_contain_text("Alpha appointment",timeout=30000)
            fixture("suspend")
            expect(a.locator("#approved")).to_be_hidden(timeout=30000)
            expect(a.locator("#approved")).not_to_have_attribute("src","/approved-client.html")
            open_module(b,"calendar","calendar")
            expect(body(b)).to_contain_text("Beta appointment")
            b.locator("#signout").click()
            expect(b.locator("#approved")).to_be_hidden()
            print("PASS: native client module routes, seven scoped submissions, server persistence, cross-client isolation, permissions, consent revocation and suspension")
        finally:
            browser.close()
finally:
    server.terminate()
    try: server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
