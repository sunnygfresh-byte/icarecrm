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
subprocess.run(['node','integration/client-emulator/batch-fixture.mjs','phase5'],check=True)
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
            # New modules use the existing native card/form primitives and real emulator streams.
            for mode,device in [("light","1440,1080"),("dark","390,844"),("light","768,1024")]:
                shell=a.frame_locator("#approved")
                shell.locator("#mode").select_option(mode)
                shell.locator("#device").select_option(device)
                for route,module,kind in [("nutrition","nutrition","logNutrition"),("calendar","calendar","requestAppointment"),("forms","checkin","submitNote")]:
                    go(a,route,module)
                    expect(form(a,kind)).to_be_visible(timeout=30000)
            a.frame_locator("#approved").locator("#device").select_option("1440,1080")
            # Exercise additional native client streams through the authenticated coach harness.
            go(a,"training","train")
            f=form(a,"logTraining")
            f.locator("[name=workoutId]").select_option("workout-1")
            f.locator("[name=reps]").fill("11")
            f.locator("[name=weightKg]").fill("31")
            f.locator("[name=rpe]").fill("7")
            f.locator("button").click()
            log=coach_row("trainingLogs",'"reps": 11')
            assert log["clientId"]=="demo-a" and log["workoutId"]=="workout-1"
            go(b,"training","train")
            expect(portal(b).locator("main")).not_to_contain_text("11 reps")
            go(a,"progress","progress")
            f=form(a,"recordWeight")
            f.locator("[name=weightKg]").fill("79.25")
            f.locator("button").click()
            weight=coach_row("measurements","79.25")
            assert weight["clientId"]=="demo-a"
            go(b,"progress","progress")
            expect(portal(b).locator("main")).not_to_contain_text("79.25 kg")
            go(a,"photos","photos")
            f=form(a,"uploadDocument")
            f.locator("input[type=file]").set_input_files({"name":"combined-a.pdf","mimeType":"application/pdf","buffer":b"%PDF-1.4 synthetic"})
            f.locator("button").click()
            doc=coach_row("documentUploads","combined-a.pdf")
            assert doc["clientId"]=="demo-a" and "data" not in doc
            expect(portal(a).locator("main")).to_contain_text("combined-a.pdf",timeout=30000)
            go(b,"photos","photos")
            expect(portal(b).locator("main")).not_to_contain_text("combined-a.pdf")
            go(a,"nutrition","nutrition")
            f=form(a,"logNutrition")
            f.locator("[name=meal]").select_option("Lunch")
            f.locator("[name=description]").fill("Phase five synthetic lunch A")
            f.locator("button").click()
            coach_row("nutritionLogs","Phase five synthetic lunch A")
            expect(portal(a).locator("main")).to_contain_text("Phase five synthetic lunch A",timeout=30000)
            go(b,"nutrition","nutrition")
            expect(form(b,"logNutrition")).to_have_count(0)
            expect(portal(b).locator("main")).not_to_contain_text("Phase five synthetic lunch A")
            go(a,"calendar","calendar")
            f=form(a,"requestAppointment")
            f.locator("[name=preferredDate]").fill("2026-12-04")
            f.locator("[name=details]").fill("Phase five synthetic request A")
            f.locator("button").click()
            coach_row("appointmentRequests","Phase five synthetic request A")
            expect(portal(a).locator("main")).to_contain_text("Phase five synthetic request A",timeout=30000)
            go(b,"calendar","calendar")
            expect(form(b,"requestAppointment")).to_have_count(0)
            expect(portal(b).locator("main")).not_to_contain_text("Phase five synthetic request A")
            go(a,"forms","checkin")
            f=form(a,"submitNote")
            f.locator("[name=text]").fill("Phase five synthetic note A")
            f.locator("button").click()
            coach_row("sharedNotes","Phase five synthetic note A")
            coach.locator("#openScopedCoach").click()
            scoped_shell=coach.frame_locator("#scopedCoach")
            scoped=scoped_shell.frame_locator("#stage iframe")
            expect(scoped.locator("body")).to_have_attribute("data-scoped-route","clients",timeout=30000)
            for route in ["training","calendar","progress","notes"]:
                scoped_shell.locator("#route").select_option(route)
                expect(scoped.locator("body")).to_have_attribute("data-scoped-route",route,timeout=30000)
                expect(scoped_shell.locator("#route")).to_have_value(route)
            for mode in ["dark","light"]:
                scoped_shell.locator("#mode").select_option(mode)
                expect(scoped.locator("body")).to_have_attribute("data-scoped-route","notes",timeout=30000)
                expect(scoped_shell.locator("#route")).to_have_value("notes")
            expect(scoped.locator("#main")).to_contain_text("Phase five synthetic note A",timeout=30000)
            expect(scoped.locator("#main")).to_contain_text("Phase five synthetic lunch A")
            # Native coach controls must produce confirmed records in the same
            # scoped emulator workspace and synchronize to the correct client only.
            scoped_shell.locator("#route").select_option("training")
            expect(scoped.locator("body")).to_have_attribute("data-scoped-route","training",timeout=30000)
            training=scoped.locator('form[data-scoped-action="logTraining"]')
            # Invalid empty submissions must not write; then submit valid values.
            training.locator("button").click()
            expect(coach.locator("#status")).to_have_text("Native coach input incomplete or invalid",timeout=30000)
            training.locator("[name=workoutId]").select_option("workout-1")
            training.locator("[name=reps]").fill("12")
            training.locator("[name=weightKg]").fill("32.5")
            training.locator("[name=rpe]").fill("7.5")
            training.locator("button").click()
            expect(coach.locator("#status")).to_have_text("Native coach save confirmed",timeout=30000)
            log=coach_row("trainingLogs",'"reps": 12')
            assert log["clientId"]=="demo-a" and log["workoutId"]=="workout-1" and log["weightKg"]==32.5
            go(a,"training","train")
            expect(portal(a).locator("main")).to_contain_text("12 reps",timeout=30000)
            go(b,"training","train")
            expect(portal(b).locator("main")).not_to_contain_text("12 reps")
            scoped_shell.locator("#route").select_option("progress")
            expect(scoped.locator("body")).to_have_attribute("data-scoped-route","progress",timeout=30000)
            weight_form=scoped.locator('form[data-scoped-action="recordWeight"]')
            weight_form.locator("[name=weightKg]").fill("81.75")
            weight_form.locator("button").click()
            expect(coach.locator("#status")).to_have_text("Native coach save confirmed",timeout=30000)
            weight=coach_row("measurements","81.75")
            assert weight["clientId"]=="demo-a"
            go(a,"progress","progress")
            expect(portal(a).locator("main")).to_contain_text("81.75 kg",timeout=30000)
            go(b,"progress","progress")
            expect(portal(b).locator("main")).not_to_contain_text("81.75 kg")
            go(a,"forms","checkin")
            scoped_shell.locator("#route").select_option("notes")
            expect(scoped.locator("body")).to_have_attribute("data-scoped-route","notes",timeout=30000)
            note=scoped.locator('form[data-scoped-action="submitNote"]')
            note.locator("[name=text]").fill("Phase five synthetic coach response A")
            note.locator("button").click()
            expect(coach.locator("#status")).to_have_text("Native coach save confirmed",timeout=30000)
            expect(portal(a).locator("main")).to_contain_text("Phase five synthetic coach response A",timeout=30000)
            go(b,"forms","checkin")
            expect(form(b,"submitNote")).to_have_count(0)
            expect(portal(b).locator("main")).not_to_contain_text("Phase five synthetic coach response A")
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
            subprocess.run(['node','integration/client-emulator/batch-fixture.mjs','phase5-revoke'],check=True)
            expect(a.frame_locator("#approved").locator("#route")).to_have_value("clients",timeout=30000)
            expect(portal(a).locator("body")).to_have_attribute("data-icare-module","profile",timeout=30000)
            for route,module,kind,secret in [("nutrition","nutrition","logNutrition","Phase five synthetic lunch A"),("calendar","calendar","requestAppointment","Phase five synthetic request A"),("forms","checkin","submitNote","Phase five synthetic coach response A")]:
                go(a,route,module)
                expect(form(a,kind)).to_have_count(0,timeout=30000)
                expect(portal(a).locator("main")).not_to_contain_text(secret)
            go(a,"photos","photos")
            expect(form(a,"uploadDocument")).to_have_count(0,timeout=30000)
            expect(portal(a).locator("main")).not_to_contain_text("combined-a.pdf")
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
