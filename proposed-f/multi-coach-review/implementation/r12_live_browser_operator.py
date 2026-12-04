"""Local authenticated candidate browser matrix, no hosted deployment or record writes.
Uses exact verified archive assets, actual Firebase login and read streams.
Never prints credentials, record data, or browser exception text.
"""
import argparse,json,os,re,subprocess,sys,urllib.request,urllib.parse,urllib.error,time
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright,expect
from r12_layout_snapshot import ROUTES,WIDTHS,EXPECTED_CASES,check_route
from importlib.util import spec_from_file_location,module_from_spec
HERE=Path(__file__).resolve().parent
spec=spec_from_file_location("pack",HERE/"prepare-r12-review-package.py")
pack=module_from_spec(spec);spec.loader.exec_module(pack)
HOST="https://icare-beta-v4-multi.pages.dev"
PROJECT="icare-beta-v4"
SAFE=re.compile(r"synthetic-[A-Za-z0-9_-]{1,89}\Z")
def need(x):
    if not x:raise ValueError("Preflight failed")
def req(url,token=None,payload=None):
    headers={"Content-Type":"application/json"}
    if token:headers["Authorization"]="Bearer "+token
    request=urllib.request.Request(url,data=json.dumps(payload).encode() if payload is not None else None,headers=headers)
    # Only fixed Google API endpoints, no redirects.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):return None
    opener=urllib.request.build_opener(NoRedirect)
    # Retry only the read-only billing check, never authentication or writes.
    billing=url=="https://cloudbilling.googleapis.com/v1/projects/"+PROJECT+"/billingInfo" and payload is None
    for attempt in range(4 if billing else 1):
        try:
            with opener.open(request,timeout=20) as r:return json.load(r)
        except urllib.error.HTTPError as exc:
            if not billing or exc.code!=429 or attempt==3:raise
            delay=billing_retry_delay(exc.headers.get("Retry-After"),attempt)
            print("Billing API rate limited; retrying read-only check in "+str(delay)+" seconds.",flush=True)
            time.sleep(delay)
def billing_retry_delay(header,attempt):
    delay=2**(attempt+1)
    if isinstance(header,str) and header.isascii() and header.isdigit() and len(header)<=3:
        delay=max(delay,int(header))
    return min(delay,30)
def open_verified_portal(page,role,cid):
    if role=="coach":
        page.locator("#target select").select_option(cid,timeout=30000)
        page.locator("#target button").click()
        page.locator("#openScopedCoach").click(timeout=30000)
    shell="#scopedCoach" if role=="coach" else "#approved"
    expect(page.locator(shell)).to_be_visible(timeout=30000)
    return shell
def reload_verified_portal(page,role,cid):
    page.reload(wait_until="domcontentloaded",timeout=30000)
    expect(page.locator("#logout" if role=="coach" else "#signout")).to_be_visible(timeout=30000)
    expect(page.locator("#login")).to_be_hidden(timeout=30000)
    return open_verified_portal(page,role,cid)
def check_signed_out(page,role):
    page.locator("#logout" if role=="coach" else "#signout").click()
    expect(page.locator("#login")).to_be_visible(timeout=30000)
    expect(page.locator("#scopedCoach" if role=="coach" else "#approved")).to_be_hidden(timeout=30000)
    page.reload(wait_until="domcontentloaded",timeout=30000)
    expect(page.locator("#login")).to_be_visible(timeout=30000)
    expect(page.locator("#scopedCoach" if role=="coach" else "#approved")).to_be_hidden(timeout=30000)
def field(doc,key):return doc.get("fields",{}).get(key,{}).get("stringValue")
def identity(config,user,role,cid):
    need(set(user)=={"email","password"} and isinstance(user["email"],str) and isinstance(user["password"],str))
    result=req("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+urllib.parse.quote(config["apiKey"],safe=""),payload={**user,"returnSecureToken":True})
    uid=result["localId"];need(SAFE.fullmatch(uid))
    token=result["idToken"]
    base="https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents/"
    ident=req(base+"icareV4Identities/"+uid,token)
    tenant=field(ident,"tenantId")
    need(SAFE.fullmatch(tenant or "") and field(ident,"role")==role and field(ident,"status")=="active")
    prefix="icareV4Tenants/"+tenant+"/"
    if role=="client":
        account=req(base+prefix+"accounts/"+uid,token)
        need(field(account,"uid")==uid and field(account,"clientId")==cid and field(account,"status")=="active")
        reverse=req(base+prefix+"clientAccountIndex/"+cid,token)
        need(field(reverse,"uid")==uid and field(reverse,"clientId")==cid)
    else:
        # Ensure the coach's entire visible roster belongs to dedicated fixtures.
        url=base+prefix+"accounts?pageSize=100"
        count=0
        while url:
            listing=req(url,token)
            for row in listing.get("documents",[]):
                a=field(row,"uid");c=field(row,"clientId")
                need(SAFE.fullmatch(a or "") and SAFE.fullmatch(c or ""))
                p=req(base+prefix+"clients/"+c+"/profile/current",token)
                need(field(p,"clientId")==c and re.match(r"^Synthetic\b",field(p,"displayName") or "",re.I))
                count+=1;need(count<=100)
            next_page=listing.get("nextPageToken")
            url=base+prefix+"accounts?pageSize=100&pageToken="+urllib.parse.quote(next_page,safe="") if next_page else None
        need(count>0)
    profile=req(base+prefix+"clients/"+cid+"/profile/current",token)
    need(field(profile,"clientId")==cid and re.match(r"^Synthetic\b",field(profile,"displayName") or "",re.I))
    return tenant,uid
def headers_for(path,raw):
    result={};active=False
    for line in raw.splitlines():
        if not line.strip() or line.startswith("#"):continue
        if not line[0].isspace():
            rule=line.strip();active=rule=="/*" or rule==path
        elif active and ":" in line:
            k,v=line.strip().split(":",1);result[k]=v.strip()
    return result
def read_network(url,method):
    u=urllib.parse.urlsplit(url)
    if u.scheme!="https":return False
    if u.hostname=="identitytoolkit.googleapis.com":
        return method=="POST" and u.path in ("/v1/accounts:signInWithPassword","/v1/accounts:lookup")
    if u.hostname=="securetoken.googleapis.com":return method=="POST" and u.path=="/v1/token"
    if u.hostname=="firestore.googleapis.com":
        # No Write channel, commit, batchWrite, patch, delete or arbitrary database path.
        return (u.path=="/google.firestore.v1.Firestore/Listen/channel" and method in ("GET","POST")) or (method=="GET" and u.path.startswith("/v1/projects/"+PROJECT+"/databases/(default)/documents/"))
    return False
def main():
    p=argparse.ArgumentParser()
    p.add_argument("folder",type=Path);p.add_argument("config",type=Path)
    args=p.parse_args();folder=args.folder.resolve();manifest=pack.verify_review(folder)
    cfg=json.loads(args.config.read_text())
    need(set(cfg)=={"apiKey","appId","projectId","authDomain"} and cfg["projectId"]==PROJECT and cfg["authDomain"]==PROJECT+".firebaseapp.com")
    with ZipFile(folder/"multi-coach-pages.REVIEW-ONLY.zip") as z:assets={name:z.read(name) for name in pack.NAMES}
    need(all(cfg[k].encode() in assets["client.js"] for k in ("apiKey","appId")))
    # Verify the exact active candidate rules using the existing local ADC.
    cmd="import {applicationDefault} from 'firebase-admin/app';const t=await applicationDefault().getAccessToken();process.stdout.write(t.access_token);"
    adc=subprocess.run(["node","--input-type=module","-e",cmd],cwd=HERE.parents[1],capture_output=True,text=True,check=True).stdout.strip()
    release=req("https://firebaserules.googleapis.com/v1/projects/"+PROJECT+"/releases/cloud.firestore",adc)
    need(re.fullmatch(r"projects/icare-beta-v4/rulesets/[A-Za-z0-9_-]+",release["rulesetName"]))
    rules=req("https://firebaserules.googleapis.com/v1/"+release["rulesetName"],adc)
    need(len(rules["source"]["files"])==1 and pack.sha(rules["source"]["files"][0]["content"].encode())==manifest["candidateRulesSHA256"])
    need(req("https://cloudbilling.googleapis.com/v1/projects/"+PROJECT+"/billingInfo",adc)["billingEnabled"] is False)
    raw=sys.stdin.buffer.read(20001);need(len(raw)<=20000)
    data=json.loads(raw);del raw
    need(set(data)=={"coach","client","clientId"} and SAFE.fullmatch(data["clientId"]))
    cid=data["clientId"]
    coach=identity(cfg,data["coach"],"coach",cid);client=identity(cfg,data["client"],"client",cid)
    need(coach[0]==client[0] and coach[1]!=client[1])
    count=0;reloads=0;signouts=0
    mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"}
    with sync_playwright() as p:
        for engine in ("chromium","webkit"):
            browser=getattr(p,engine).launch()
            try:
                for role in ("coach","client"):
                    page=browser.new_page(viewport={"width":1440,"height":1000},service_workers="block")
                    page.set_default_timeout(20000)
                    errors=[]
                    page.on("pageerror",lambda e:errors.append(type(e).__name__))
                    def serve(r):
                        u=urllib.parse.urlsplit(r.request.url)
                        if u.scheme=="https" and u.netloc==urllib.parse.urlsplit(HOST).netloc:
                            path=u.path;name=path.lstrip("/")
                            if name in ("coach","client"):name+=".html"
                            if name in assets and name not in ("_worker.js","_headers","_routes.json") and r.request.method=="GET":
                                hdr=headers_for(path,assets["_headers"].decode())
                                hdr["Content-Type"]=mime.get(Path(name).suffix,"application/octet-stream")
                                r.fulfill(status=200,headers=hdr,body=assets[name]);return
                            r.abort();return
                        if read_network(r.request.url,r.request.method):r.continue_()
                        else:r.abort()
                    page.route("**/*",serve)
                    try:
                        page.goto(HOST+"/"+role)
                        page.locator("#login [name=email]").fill(data[role]["email"])
                        page.locator("#login [name=password]").fill(data[role]["password"])
                        page.locator("#login button").click()
                        shell=open_verified_portal(page,role,cid)
                        print("SIGNED IN: "+engine+" "+role,flush=True)
                        portal=page.frame_locator(shell)
                        for width in WIDTHS:
                            page.set_viewport_size({"width":width,"height":1000 if width>=768 else 844})
                            if width in (1440,390):
                                print("RELOAD: "+engine+" "+role+" "+str(width),flush=True)
                                shell=reload_verified_portal(page,role,cid)
                                portal=page.frame_locator(shell)
                                portal.locator("#mode").select_option("light")
                                check_route(page,shell,role,"home","light",width,cid)
                                need(not errors)
                                reloads+=1
                            for mode in ("light","dark"):
                                portal.locator("#mode").select_option(mode)
                                print(f"RUNNING {engine} {role} {width}px {mode}: {count}/{EXPECTED_CASES}",flush=True)
                                for route in ROUTES[role]:
                                    try:check_route(page,shell,role,route,mode,width,cid)
                                    except Exception:
                                        print(f"RETRY {engine} {role} {width}px {mode} {route}",flush=True)
                                        try:check_route(page,shell,role,route,mode,width,cid)
                                        except Exception:
                                            print(f"FAILED {engine} {role} {width}px {mode} {route}",flush=True)
                                            raise RuntimeError("Persistent route failure") from None
                                    need(not errors)
                                    count+=1
                                print(f"PROGRESS {count}/{EXPECTED_CASES}",flush=True)
                        check_signed_out(page,role)
                        need(not errors)
                        signouts+=1
                        print("SIGN-OUT AND RELOAD PASS: "+engine+" "+role,flush=True)
                    finally:page.close()
            finally:browser.close()
    need(count==EXPECTED_CASES and reloads==8 and signouts==4)
    need(req("https://firebaserules.googleapis.com/v1/projects/"+PROJECT+"/releases/cloud.firestore",adc)["rulesetName"]==release["rulesetName"])
    evidence={"scope":"authenticated synthetic browser routes using exact locally intercepted candidate assets; not hosted deployment or pixel parity","sourceCommit":manifest["sourceCommit"],"archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"],"browserAcceptance":"PASS","assertions":count,"sameTabAuthenticatedReloads":reloads,"signOutReloadChecks":signouts,"sessionPersistence":"PASS","releaseEligible":False,"deployment":"NOT EXECUTED"}
    fd=os.open(folder/"live-browser-evidence.json",os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w") as f:json.dump(evidence,f,indent=2);f.write("\n")
    print("PASS: 504 route checks, eight authenticated same-tab reloads and four sign-out/reload checks. HOLD.")
if __name__=="__main__":
    try:main()
    except Exception as exc:
        print("BLOCKED: authenticated browser acceptance ("+type(exc).__name__+"). No record writes or deployment.",file=sys.stderr);sys.exit(1)
