"""Read-only WebKit reload diagnostic, no rule activation, provider writes or deploy."""
import hashlib,importlib.util,json,os,re,sys,subprocess,urllib.parse
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright,expect
SOURCE="9e758a7000581ac7800a8c30be975fbb51250f63"
HELPER="5e761a90f980f9dadeec5c037bfd3657b81bce11"
def need(x,msg):
    if not x:raise RuntimeError(msg)
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def sha(b):return hashlib.sha256(b).hexdigest()
def category(e):
    s=str(e).lower()
    for key,terms in (
        ("indexeddb",("indexeddb","indexed db","idb")),
        ("session-storage",("sessionstorage","session storage")),
        ("local-storage",("localstorage","local storage")),
        ("storage-access",("storage","quotaexceeded")),
        ("security-or-origin",("securityerror","cross-origin","access is denied","insecure")),
        ("timeout",("timeout","timed out")),
        ("network",("network","fetch","connection")),
        ("null-or-undefined",("undefined","null is not","null has no"))):
        if any(t in s for t in terms):return key
    return "other"
def main(operator,batch):
    need(os.name=="nt" and operator.name=="private-beta-operator","Wrong local workspace")
    need(not (operator/"r12-final-live.lock").exists(),"Live runner is still active")
    need(not os.getenv("FIRESTORE_EMULATOR_HOST") and not os.getenv("FIREBASE_AUTH_EMULATOR_HOST"),"Unexpected emulator")
    paths=sorted(operator.glob("r12-final-9e758a7-*/review/final-live-recovery.HOLD.json"),key=lambda p:p.stat().st_mtime,reverse=True)
    need(bool(paths),"Recovery receipt missing")
    recovery=read(paths[0]);review=paths[0].parent;work=review.parent
    need(recovery["sourceCommit"]==SOURCE and recovery["passedGates"]==["firebase","sync","media"] and all(recovery.get(k) is True for k in ("rulesRestored","registryClean","propagationVerified","syntheticConsentOff")),"Latest attempt does not match recovered checkpoint")
    attempt=read(review/"final-live-attempt.HOLD.json")
    need(attempt["attempt"]==recovery["attempt"],"Recovery attempt mismatch")
    orig=Path(read(work/"resumed-checkpoint.HOLD.json")["priorReview"]).resolve()
    for _ in range(5):
        if (orig.parent/"source").is_dir():break
        link=read(orig.parent/"resumed-checkpoint.HOLD.json")
        orig=Path(link.get("sourceReview",link["priorReview"])).resolve()
        need(orig.name=="review" and orig.parent.parent==operator,"Unexpected source workspace")
    repo=orig.parent/"source";impl=repo/"proposed-f/multi-coach-review/implementation";package=repo/"proposed-f"
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=repo).decode().strip()==SOURCE,"Wrong source")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=repo).strip(),"Tracked source changed")
    hp=work/"helpers/r12-authorized-live-batch.py";raw=hp.read_bytes()
    need(hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==HELPER,"Helper mismatch")
    spec=importlib.util.spec_from_file_location("helper",hp);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    sys.path.insert(0,str(impl))
    import r12_live_browser_operator as b
    v=b.pack.verify_review(review)
    need(all(v[k]==recovery[k]==attempt[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")),"Archive evidence mismatch")
    adc=m.node_text(m.ADC,package).strip()
    release=m.request(m.RULEBASE+m.RELEASE,token=adc)[1]["rulesetName"]
    need(release==attempt["previousRuleset"],"Prior rules not active")
    rules=m.request(m.RULEBASE+release,token=adc)[1]["source"]["files"]
    need(len(rules)==1 and sha(rules[0]["content"].encode())==v["previousRulesSHA256"],"Prior rules checksum mismatch")
    need(not m.request(m.DB+"/"+m.REG.rstrip("/")+"?pageSize=1",token=adc)[1].get("documents"),"Registry not empty")
    print("PASS: exact archive, restored rules and empty test registry; read-only diagnostic.",flush=True)
    cfg=read(batch/"inputs/public-config.json")
    actors=json.loads(m.node_text(m.META,package,json.dumps(m.TENANTS)))
    first=m.decrypt_saved(operator,"iphone-logins.dpapi")
    second=m.decrypt_saved(operator,"r12-second-synthetic-passwords.dpapi")
    with ZipFile(review/"multi-coach-pages.REVIEW-ONLY.zip") as z:assets={n:z.read(n) for n in b.pack.NAMES}
    mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"}
    results=[]
    with sync_playwright() as p:
        for role in ("coach","client"):
            a=actors[role+"A"];cid=actors["clientA"]["cid"]
            password=m.saved_password(first,a["email"],role) or m.saved_password(second,a["email"],role,role_only=False)
            need(bool(password),"Synthetic password missing")
            user={"email":a["email"],"password":password}
            b.identity(cfg,user,role,cid)
            browser=p.webkit.launch()
            page=browser.new_page(viewport={"width":1440,"height":1000},service_workers="block")
            page.set_default_timeout(20000)
            errors=[];seen=set();old=set();old_urls=set();seen_urls=set();post_responses=set();runtime=[];observations=[]
            def classify_url(url):
                try:
                    u=urllib.parse.urlsplit(url)
                    q=urllib.parse.parse_qs(u.query)
                    exact=u.scheme=="https" and u.netloc=="firestore.googleapis.com" and u.path=="/google.firestore.v1.Firestore/Listen/channel" and not u.fragment
                    correct=q.get("database")==["projects/icare-beta-v4/databases/(default)"]
                    sid=q.get("SID",[])
                    return exact,correct,sid[0] if len(sid)==1 else None,q
                except Exception:return False,False,None,{}
            def request(r):
                exact,correct,sid,q=classify_url(r.url)
                if exact and correct:
                    seen_urls.add(r.url)
                    if sid:seen.add(sid)
            def response(r):
                exact,correct,sid,q=classify_url(r.url)
                if stage=="after reload verification" and exact and correct and r.status==200 and sid and sid not in old:
                    post_responses.add(sid)
            def runtime_fault(kind):
                runtime.append(kind)
                print("ACTUAL RUNTIME EVENT: "+role+" "+("rejection" if kind=="rejection" else "error"),flush=True)
            page.expose_function("__r12Fault",runtime_fault)
            page.add_init_script("""(()=>{const notify=window.__r12Fault;const report=(k)=>{try{void notify(k).catch(()=>{});}catch{}};window.addEventListener('error',e=>{if(e instanceof ErrorEvent)report('error');},true);window.addEventListener('unhandledrejection',()=>report('rejection'),true);})()""")
            def error(e):
                msg=str(getattr(e,"message",None) or str(e))
                urlmatch=re.search(r"https://[^\s]+",msg)
                url=urlmatch[0] if urlmatch else ""
                exact,correct,sid,q=classify_url(url)
                access="due to access control checks" in msg.lower()
                prefix=msg[:urlmatch.start()].strip() if urlmatch else ""
                kind=next((k for k in ("XMLHttpRequest","Fetch API","Beacon API") if prefix.startswith(k)),"unrecognized")
                same_old_sid=bool(sid and sid in old)
                same_old_url=url in old_urls
                terminate=q.get("TYPE")==["terminate"]
                # Diagnostic only: nothing is waived and no acceptance receipt is produced.
                item={"phase":stage,"accessControl":access,"prefix":kind,"listenPath":exact,"databaseMatches":correct,"hasSID":bool(sid),"oldSID":same_old_sid,"oldURL":same_old_url,"terminate":terminate}
                errors.append(item)
                if item not in observations:
                    observations.append(item)
                    print("ERROR FEATURES "+role+": "+json.dumps(item,separators=(",",":")),flush=True)
            page.on("request",request)
            page.on("response",response)
            page.on("pageerror",error)
            def serve(r):
                u=urllib.parse.urlsplit(r.request.url)
                if u.scheme=="https" and u.netloc==urllib.parse.urlsplit(b.HOST).netloc:
                    path=u.path;name=path.lstrip("/")
                    if name in ("coach","client"):name+=".html"
                    if name in assets and name not in ("_worker.js","_headers","_routes.json") and r.request.method=="GET":
                        headers=b.headers_for(path,assets["_headers"].decode())
                        headers["Content-Type"]=mime.get(Path(name).suffix,"application/octet-stream")
                        r.fulfill(status=200,headers=headers,body=assets[name]);return
                    r.abort();return
                if b.read_network(r.request.url,r.request.method):r.continue_()
                else:r.abort()
            page.route("**/*",serve)
            stage="initial sign-in"
            try:
                print("TEST: WebKit "+role,flush=True)
                page.goto(b.HOST+"/"+role)
                page.locator("#login [name=email]").fill(a["email"])
                page.locator("#login [name=password]").fill(password)
                page.locator("#login button").click()
                b.open_verified_portal(page,role,cid)
                print("PASS: initial sign-in and portal",flush=True)
                old.update(seen);old_urls.update(seen_urls)
                print("OLD LISTEN STREAMS "+role+": "+str(len(old)),flush=True)
                stage="reload navigation"
                page.reload(wait_until="domcontentloaded",timeout=30000)
                print("PASS: reload navigation",flush=True)
                stage="restored authentication"
                expect(page.locator("#logout" if role=="coach" else "#signout")).to_be_visible(timeout=30000)
                expect(page.locator("#login")).to_be_hidden(timeout=30000)
                print("PASS: session restored",flush=True)
                stage="reopen verified portal"
                shell=b.open_verified_portal(page,role,cid)
                print("PASS: portal reopened",flush=True)
                stage="home layout"
                page.frame_locator(shell).locator("#mode").select_option("light")
                b.check_route(page,shell,role,"home","light",1440,cid)
                print("PASS: home layout",flush=True)
                stage="after reload verification"
                # Observe new server responses without changing application data.
                page.wait_for_timeout(5000)
                print("NEW LISTEN 200 RESPONSES "+role+": "+str(len(post_responses)),flush=True)
                print("ACTUAL RUNTIME EVENTS "+role+": "+str(len(runtime)),flush=True)
                results.append((role,"RELOAD WORKED; ERRORS OBSERVED" if errors or runtime else "PASS"))
            except Exception as e:
                print("FAIL: "+role+" / "+stage+" / "+category(e),flush=True)
                results.append((role,"FAIL"))
            finally:
                print("PAGE ERROR COUNT "+role+": "+str(len(errors)),flush=True)
                page.close();browser.close()
    need(m.request(m.RULEBASE+m.RELEASE,token=adc)[1]["rulesetName"]==release,"Rules changed during diagnosis")
    need(not m.request(m.DB+"/"+m.REG.rstrip("/")+"?pageSize=1",token=adc)[1].get("documents"),"Registry changed during diagnosis")
    print("DIAGNOSTIC COMPLETE: "+", ".join(r+"="+x for r,x in results)+". Baseline rules only; not release acceptance. No deployment.",flush=True)
if __name__=="__main__":
    try:main(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
    except Exception as e:
        print("DIAGNOSTIC BLOCKED: "+type(e).__name__+" / "+category(e)+". No deployment.",flush=True);sys.exit(1)
