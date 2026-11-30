"""Isolated browser smoke tests for the existing V4 synchronization harness.
Only synthetic accounts, loopback emulator endpoints, and no real data.
"""
import json
import os
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect, TimeoutError as PlaywrightTimeoutError

BASE = "http://127.0.0.1:4174"
if os.environ.get("FIREBASE_AUTH_EMULATOR_HOST") != "127.0.0.1:9099" or os.environ.get("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8080":
    raise RuntimeError("Both isolated emulator hosts required")
server = subprocess.Popen(["node", "sync/serve.mjs"])
try:
    for attempt in range(50):
        try:
            with urlopen(BASE, timeout=1) as response:
                if response.status == 200:
                    break
        except OSError:
            time.sleep(.2)
    else:
        raise RuntimeError("Loopback harness unavailable")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, chromium_sandbox=True, **({'channel': 'chrome'} if os.environ.get('ICARE_BROWSER_CHANNEL') == 'chrome' else {}))
        contexts = [browser.new_context(bypass_csp=False, service_workers='block') for _ in range(3)]
        for context in contexts:
            context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(("http://127.0.0.1:4174/", "http://127.0.0.1:9099/", "http://127.0.0.1:8080/")) else route.abort())
        coach, client_a, client_b = [context.new_page() for context in contexts]

        def login(page, email, role):
            page.goto(BASE)
            page.locator("#login [name=email]").fill(email)
            page.locator("#login [name=password]").fill("DemoOnly-123456")
            page.locator("#login button").click()
            expect(page.locator("#identity")).to_contain_text(role, timeout=30000)

        def rows(page, kind, text):
            # Read rendered, server-confirmed rows through a locator; parse and
            # poll in Python rather than evaluating JavaScript under strict CSP.
            locator = page.locator("#rows")
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                remaining_ms = max(1, int((deadline - time.monotonic()) * 1000))
                try:
                    payload = json.loads(locator.inner_text(timeout=min(1000, remaining_ms)))
                except (json.JSONDecodeError, PlaywrightTimeoutError):
                    payload = None
                channel = payload.get(kind, []) if isinstance(payload, dict) else []
                if isinstance(channel, list) and any(
                    isinstance(row, dict) and text in json.dumps(row, ensure_ascii=False)
                    for row in channel
                ):
                    return
                time.sleep(min(0.1, max(0, deadline - time.monotonic())))
            raise AssertionError(f"Timed out waiting for confirmed {kind} row containing {text!r}")

        def send(page, text):
            page.locator("#message [name=text]").fill(text)
            page.locator("#message button").click()

        login(coach, "coach@example.test", "coach · demo-coach")
        login(client_a, "client-a@example.test", "client · demo-client-a")
        login(client_b, "client-b@example.test", "client · demo-client-b")
        coach.locator("#target [name=cid]").fill("demo-a")
        coach.locator("#target button").click()
        expect(client_a.locator("#client")).to_have_text("demo-a")
        expect(client_b.locator("#client")).to_have_text("demo-b")
        # New scoped module reads and writes, using only seeded emulator data.
        rows(coach, "profile", "Synthetic demo-a")
        rows(client_a, "profile", "Synthetic demo-a")
        rows(client_b, "profile", "Synthetic demo-b")
        expect(client_b.locator("#rows")).not_to_contain_text("Synthetic demo-a")
        rows(client_a, "programs", "Foundation")
        rows(client_a, "workouts", "Synthetic strength session")
        rows(client_a, "calendar", "Synthetic appointment")
        client_a.locator("#contact [name=goal]").fill("Synthetic updated goal")
        client_a.locator("#contact button").click()
        rows(coach, "contact", "Synthetic updated goal")
        expect(client_b.locator("#rows")).not_to_contain_text("Synthetic updated goal")
        client_a.locator("#training [name=workoutId]").fill("workout-1")
        client_a.locator("#training [name=reps]").fill("8")
        client_a.locator("#training [name=weightKg]").fill("25")
        client_a.locator("#training [name=rpe]").fill("7")
        client_a.locator("#training button").click()
        rows(coach, "trainingLogs", "workout-1")
        expect(client_b.locator("#rows")).not_to_contain_text('"createdByUid": "demo-client-a"')
        expect(client_a.locator("#message")).to_be_hidden()
        coach.locator("#permissions [name=read]").check()
        coach.locator("#permissions [name=send]").check()
        coach.locator("#permissions button").click()
        expect(client_a.locator("#message")).to_be_visible(timeout=30000)
        send(coach, "Synthetic coach message")
        rows(client_a,"messages","Synthetic coach message")
        send(client_a,"Synthetic client reply")
        rows(coach,"messages","Synthetic client reply")
        expect(client_b.locator("#message")).to_be_hidden()
        assert "Synthetic coach message" not in client_b.locator("#rows").inner_text()
        assert "Synthetic client reply" not in client_b.locator("#rows").inner_text()
        client_a.locator("#checkin [name=energy]").fill("8")
        client_a.locator("#checkin [name=reflection]").fill("Synthetic check-in")
        client_a.locator("#checkin button").click()
        rows(coach,"checkins","Synthetic check-in")
        checkin = next(row for row in json.loads(coach.locator("#rows").inner_text())["checkins"] if row["reflection"]=="Synthetic check-in")
        coach.locator("#review [name=checkinId]").fill(checkin["id"])
        coach.locator("#review [name=response]").fill("Synthetic review")
        coach.locator("#review button").click()
        rows(client_a,"checkinReviews","Synthetic review")
        client_a.locator("#weight [name=weightKg]").fill("77.2")
        client_a.locator("#weight button").click()
        rows(coach,"measurements","77.2")
        # New media permissions are default-denied. Grant only to client A.
        expect(client_a.locator("#photoUpload")).to_be_hidden()
        expect(client_a.locator("#documentUpload")).to_be_hidden()
        for field in ["uploadPhotos","viewPhotos","uploadDocuments","viewResources"]:
            coach.locator(f"#uploadPermissions [name={field}]").check()
        coach.locator("#uploadPermissions button").click()
        expect(client_a.locator("#documentUpload")).to_be_visible(timeout=30000)
        expect(client_a.locator("#photoUpload")).to_be_hidden()
        coach.locator("#photoConsent [name=granted]").check()
        coach.locator("#photoConsent button").click()
        expect(client_a.locator("#photoUpload")).to_be_visible(timeout=30000)
        client_a.locator("#photoUpload input").set_input_files({"name":"synthetic.jpg","mimeType":"image/jpeg","buffer":b"\xff\xd8\xff\xd9"})
        client_a.locator("#photoUpload button").click()
        rows(coach,"photoUploads","synthetic.jpg")
        rows(client_a,"photoUploads","synthetic.jpg")
        client_a.locator("#documentUpload input").set_input_files({"name":"synthetic.pdf","mimeType":"application/pdf","buffer":b"%PDF-1.4 synthetic"})
        client_a.locator("#documentUpload button").click()
        rows(coach,"documentUploads","synthetic.pdf")
        rows(client_a,"documentUploads","synthetic.pdf")
        expect(client_b.locator("#rows")).not_to_contain_text("synthetic.jpg")
        expect(client_b.locator("#rows")).not_to_contain_text("synthetic.pdf")
        expect(client_b.locator("#photoUpload")).to_be_hidden()
        expect(client_b.locator("#documentUpload")).to_be_hidden()
        # Only metadata is rendered; never include raw base64.
        expect(coach.locator("#rows")).not_to_contain_text('"base64"')
        coach.locator("#photoConsent [name=granted]").uncheck()
        coach.locator("#photoConsent button").click()
        expect(client_a.locator("#photoUpload")).to_be_hidden(timeout=30000)
        expect(client_a.locator("#rows")).not_to_contain_text("synthetic.jpg",timeout=30000)
        # The form resets after a confirmed write, so set both flags false explicitly.
        coach.locator("#permissions [name=read]").uncheck()
        coach.locator("#permissions [name=send]").uncheck()
        coach.locator("#permissions button").click()
        expect(client_a.locator("#message")).to_be_hidden(timeout=30000)
        expect(client_a.locator("#rows")).not_to_contain_text("Synthetic coach message", timeout=30000)
        client_a.locator("#logout").click()
        expect(client_a.locator("#protected")).to_be_hidden()
        expect(client_a.locator("#rows")).to_be_empty()
        browser.close()
        print("PASS: real emulator sign-in, two-way messages, check-in/review, weight sync, cross-client display isolation, revocation and sign-out. Harness only; not Proposal F UI parity.")
finally:
    server.terminate()
    try:
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
