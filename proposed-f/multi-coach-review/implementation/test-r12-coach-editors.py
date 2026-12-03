import json
import os
import sys
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import expect,sync_playwright

base="https://icare-beta-v4-multi.pages.dev"
candidate=Path(os.environ["ICARE_R12_CANDIDATE"])
users={u["role"]:u for u in json.load(sys.stdin)}
step="setup"
try:
    with sync_playwright() as p:
        browser=p.webkit.launch()
        def open_portal(role,settings):
            page=browser.new_context(**settings).new_page()
            def staged(name):
                def use_candidate(route):
                    response=route.fetch()
                    route.fulfill(response=response,body=(candidate/name).read_bytes())
                return use_candidate
            for file in (role+".js","scoped-coach.html" if role=="coach" else "approved-client.html"):
                page.route(base+"/"+file,staged(file))
            page.goto(base+"/"+role)
            form=page.locator("#login")
            form.locator("[name=email]").fill(users[role]["email"])
            form.locator("[name=password]").fill(users[role]["password"])
            form.locator("button").click()
            return page
        coach=open_portal("coach",{"viewport":{"width":1440,"height":1080}})
        client=open_portal("client",p.devices["iPhone 13"])
        step="select authorized Coach profile"
        coach.locator("#target select").select_option("synthetic-client-1",timeout=25000)
        coach.locator("#target button").click()
        coach.locator("#openScopedCoach").click(timeout=25000)
        cs=coach.frame_locator("#scopedCoach")
        body=cs.frame_locator("#stage iframe")
        ls=client.frame_locator("#approved")
        lm=ls.frame_locator("#stage iframe").frame_locator("#mod")
        expect(lm.locator("body")).to_have_attribute("data-icare-profile","synthetic-client-1",timeout=25000)
        for action,route,mode in (("program","training","light"),("workout","training","dark"),("appointment","calendar","light")):
            step="add "+action
            cs.locator("#mode").select_option(mode)
            cs.locator("#route").select_option(route)
            body.get_by_role("button",name="Add "+action,exact=True).click(timeout=20000)
            editor=body.locator("#editorForm")
            title="Synthetic R12 "+action+" "+uuid4().hex
            fields={"title":title}
            if action=="appointment":fields.update(date="2026-12-16",time="10:00")
            editor.evaluate("(form,fields)=>{for(const [k,v] of Object.entries(fields))form.elements[k].value=v;form.requestSubmit()}",fields)
            expect(body.locator("#main")).to_contain_text(title,timeout=20000)
            if action!="program":
                step="receive "+action+" on the Client"
                ls.locator("#mode").select_option(mode)
                ls.locator("#route").select_option(route)
                expect(lm.locator("main")).to_contain_text(title,timeout=20000)
            print("PASS: native Coach",action,"created through live Firestore"+("; visible in Client portal" if action!="program" else ""),flush=True)
            if os.environ.get("ICARE_R12_EDIT"):
                step="edit newly created "+action
                body.get_by_role("button",name="Edit "+title,exact=True).click(timeout=20000)
                revised=title+" updated"
                editor=body.locator("#editorForm")
                assert editor.locator('[name="revision"]').input_value()=="1"
                editor.evaluate("(form,title)=>{form.elements.title.value=title;form.requestSubmit()}",revised)
                expect(body.locator("#main")).to_contain_text(revised,timeout=20000)
                if action!="program":
                    expect(lm.locator("main")).to_contain_text(revised,timeout=20000)
                print("PASS: native Coach",action,"edit saved with revision check",flush=True)
except Exception as exc:
    print("FAIL:",step,type(exc).__name__,flush=True)
    sys.exit(1)

