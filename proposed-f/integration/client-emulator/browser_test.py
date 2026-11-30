"""Actual isolated client portal smoke test; no live accounts, writes or production configuration."""
import os
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:4176/"
assert os.environ.get("FIREBASE_AUTH_EMULATOR_HOST") == "127.0.0.1:9099"
assert os.environ.get("FIRESTORE_EMULATOR_HOST") == "127.0.0.1:8080"
server = subprocess.Popen(["node", "integration/client-emulator/serve.mjs"])
try:
    for _ in range(80):
        if server.poll() is not None:
            raise RuntimeError("Isolated portal server exited")
        try:
            with urlopen(BASE, timeout=1) as response:
                if response.status == 200:
                    break
        except OSError:
            time.sleep(.25)
    else:
        raise RuntimeError("Isolated portal unavailable")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, chromium_sandbox=True)
        try:
            contexts = [browser.new_context(viewport={"width":1600,"height":1100}, bypass_csp=False, service_workers="block") for _ in range(2)]
            for context in contexts:
                context.route("**/*", lambda route: route.continue_() if route.request.url.startswith((BASE,"http://127.0.0.1:9099/","http://127.0.0.1:8080/")) else route.abort())
            a,b=[c.new_page() for c in contexts]
            def login(page,email):
                page.goto(BASE)
                expect(page.locator("#approved")).to_be_hidden()
                page.locator("#login [name=email]").fill(email)
                page.locator("#login [name=password]").fill("DemoOnly-123456")
                page.locator("#login button").click()
                expect(page.locator("#status")).to_have_text("Client verified",timeout=30000)
                expect(page.locator("#approved")).to_be_visible(timeout=30000)
            def verify(page,own,foreign):
                shell=page.frame_locator("#approved")
                portal=shell.frame_locator("#stage iframe").frame_locator("#mod")
                expect(portal.locator("body")).to_have_attribute("data-icare-profile",own,timeout=30000)
                expect(portal.locator("input[value='Synthetic "+own+"']")).to_be_visible()
                expect(portal.locator("input[value='Synthetic "+foreign+"']")).to_have_count(0)
                expect(portal.locator("input[value='Foundation']")).to_be_visible()
                expect(portal.locator("input[value='2026-12-01']")).to_be_visible()
                expect(portal.locator("[data-icare-profile-fields] input:not([readonly])")).to_have_count(0)
                expect(shell.locator("#role")).to_be_disabled()
                expect(shell.locator("#route")).to_be_enabled()
                expect(shell.locator("#view")).to_be_disabled()
            login(a,"client-a@example.test")
            login(b,"client-b@example.test")
            for mode in ["light","dark"]:
                for device in ["1440,1080","768,1024","390,844"]:
                    for page,own,foreign in [(a,"demo-a","demo-b"),(b,"demo-b","demo-a")]:
                        shell=page.frame_locator("#approved")
                        shell.locator("#mode").select_option(mode)
                        shell.locator("#device").select_option(device)
                        verify(page,own,foreign)
            a.locator("#signout").click()
            expect(a.locator("#approved")).to_be_hidden()
            expect(a.locator("#approved")).not_to_have_attribute("src","/approved-client.html")
            verify(b,"demo-b","demo-a")
            login(a,"client-b@example.test")
            verify(a,"demo-b","demo-a")
            print("PASS: native read-only profile, two independent emulator accounts, theme and viewport matrix, sign-out and account switch.")
        finally:
            browser.close()
finally:
    server.terminate()
    try:
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
