#!/usr/bin/env python3
"""Exact green R12 candidate, owner-local final live verification. Never deploys."""
import argparse,base64,getpass,hashlib,importlib.util,io,json,os,re,secrets,shutil,signal,subprocess,sys,tempfile,time,urllib.parse,zipfile
from pathlib import Path
SOURCE="9e758a7000581ac7800a8c30be975fbb51250f63"
RUN=47426512837
ARTIFACT=15890756439
DIGEST="f02d89800f301947706ed61d994ecb5baa8d013d4b7ffe5ddcfa7963bd0544bd"
GALLERY=15890531591
GALLERY_DIGEST="90d399489776a342733d257d63164ccbe9394a73148ffc9463223a5db6d57518"
OLD="41982ac855a4744eee1239e3541dc732c5c20c2a"
HELPER="3a6cb001ff76bf7b60fa181c16f5374c0941c949"
PINS={"r12-authorized-live-batch.py":"5e761a90f980f9dadeec5c037bfd3657b81bce11","r12-scoped-local-batch.py":"2cd9b254d6af770778a0a5fc50e825e00c042f49","r12-local-release-batch.py":"a22c44fea139a7b447912744b554af0cd256585a"}
REPO="sunnygfresh-byte/icarecrm"
IMPL=Path("proposed-f/multi-coach-review/implementation")
def need(x,msg):
    if not x:raise RuntimeError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def load(path):
    spec=importlib.util.spec_from_file_location("r12_"+path.stem.replace("-","_"),path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
def cmd(args,cwd=None,env=None,timeout=300):
    argv=list(map(str,args))
    if argv[0]=="npm" and os.name=="nt":argv[0]=shutil.which("npm.cmd") or "npm.cmd"
    r=subprocess.run(argv,cwd=cwd,env=env,capture_output=True,timeout=timeout)
    need(r.returncode==0,"Command blocked: "+Path(argv[0]).name)
    return r.stdout
def gh(path):return cmd(["gh","api","repos/"+REPO+"/"+path])
def saved_helpers(folder):
    folder.mkdir()
    for name,pin in PINS.items():
        obj=json.loads(gh("contents/"+(IMPL/name).as_posix()+"?ref="+HELPER))
        raw=base64.b64decode(obj["content"])
        need(obj["sha"]==pin and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==pin,"Helper pin mismatch")
        (folder/name).write_bytes(raw)
    return tuple(load(folder/n) for n in PINS)
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def write(p,obj):
    with p.open("x",encoding="utf8") as f:json.dump(obj,f,indent=2);f.write("\n")
def safe_artifact(id,digest,expected=None):
    meta=json.loads(gh("actions/artifacts/"+str(id)))
    need(meta["expired"] is False and meta["digest"]=="sha256:"+digest,"CI artifact metadata mismatch")
    need(0<meta["size_in_bytes"]<=200_000_000,"Unexpected artifact size")
    raw=gh("actions/artifacts/"+str(id)+"/zip")
    need(sha(raw)==digest,"CI artifact digest mismatch")
    z=zipfile.ZipFile(io.BytesIO(raw))
    names=z.namelist()
    need(len(names)==len(set(names)) and all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,150}",n) for n in names),"Unsafe artifact inventory")
    need(all(0<i.file_size<=20_000_000 and not i.is_dir() for i in z.infolist()),"Unsafe artifact entry")
    if expected is not None:need(set(names)==set(expected),"Unexpected evidence inventory")
    return meta,raw,z
def browser_child():
    # Test driver only. App bytes remain the exact CI-tested archive.
    folder,config,impl,gallery=map(Path,sys.argv[2:])
    sys.path.insert(0,str(impl))
    import r12_live_browser_operator as b
    original=b.check_route
    def capture(page,shell,role,route,mode,width,cid):
        result=original(page,shell,role,route,mode,width,cid)
        if width in (1440,390) and page.context.browser.browser_type.name=="chromium":
            name=f"{role}-{width}-{mode}-{route}-authenticated.png"
            page.frame_locator(shell).locator("#stage iframe").screenshot(path=str(gallery/name),animations="disabled",timeout=15000)
        return result
    b.check_route=capture
    sys.argv=[str(impl/"r12_live_browser_operator.py"),str(folder),str(config)]
    b.main()
def run_gate(argv,payload,cwd,env,visible=False,timeout=900):
    p=subprocess.Popen(list(map(str,argv)),cwd=cwd,env=env,stdin=subprocess.PIPE,stdout=None if visible else subprocess.PIPE,stderr=subprocess.PIPE,creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    try:
        out,err=p.communicate(json.dumps(payload).encode(),timeout=timeout)
        if p.returncode!=0:
            # Only emit fixed diagnostic vocabulary, never raw provider logs.
            e=(err or b"").decode("utf8",errors="replace")
            for line in e.splitlines():
                if re.fullmatch(r"BLOCKED at (?:live environment preflight|read-only live environment preflight|synthetic account verification|identity and account isolation|recheck active candidate rules|synthetic record authorization [A-Za-z]+|verify dedicated synthetic identities|(?:client-photo|client-document) (?:initial consent and isolation|grant consent|actual Cloudinary upload|actual private retrieval and listing|withdraw consent|verify access denied after withdrawal)) \((?:AssertionError|TypeError|Error|AbortError|TimeoutError)\)\..*",line):
                    print(line.split(").")[0]+")",flush=True)
                    break
            raise RuntimeError("Live gate stopped; exact evidence not accepted")
        return out or b""
    finally:
        if p.poll() is None:
            subprocess.run(["taskkill","/PID",str(p.pid),"/T","/F"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30)
            p.wait(timeout=30)
def main(batch,execute):
    need(os.name=="nt" and execute,"Explicit owner-local synthetic acceptance required")
    need(not os.environ.get("FIRESTORE_EMULATOR_HOST") and not os.environ.get("FIREBASE_AUTH_EMULATOR_HOST"),"Unexpected emulator environment")
    batch=batch.resolve();operator=batch.parent
    need(operator.name=="private-beta-operator" and batch.name.startswith("r12-41982ac-"),"Wrong previous private batch")
    prior_source=batch/"source";need(cmd(["git","rev-parse","HEAD"],prior_source).decode().strip()==OLD,"Previous source differs")
    # Refuse concurrent attempts, even if started in a second PowerShell window.
    lock=operator/"r12-final-live.lock"
    with lock.open("x",encoding="utf8") as f:f.write(str(os.getpid()))
    try:execute_batch(batch,operator,prior_source)
    finally:lock.unlink(missing_ok=True)
def execute_batch(batch,operator,prior_source):
    work=Path(tempfile.mkdtemp(prefix="r12-final-9e758a7-",dir=operator))
    print("Private final release workspace: "+str(work),flush=True)
    m,scope,helper=saved_helpers(work/"helpers")
    oldop=load(prior_source/IMPL/"r12-operational-acceptance.py")
    candidates=[]
    for j in batch.glob("r12-scoped-*/review/authorized-live-attempt.HOLD.json"):
        r=j.parent
        if all((r/oldop.FILES[g]).is_file() for g in ("firebase","sync","media")):candidates.append(r)
    need(len(candidates)==1,"Exactly one previous completed Firebase/sync/media checkpoint required")
    prior=candidates[0];oldmanifest=oldop.master.package.verify_review(prior)
    need(oldmanifest["sourceCommit"]==OLD and oldmanifest["candidateRulesSHA256"]==m.RULES,"Previous scoped candidate differs")
    for g in ("firebase","sync","media"):oldop.validate_gate(g,prior/oldop.FILES[g],oldmanifest)
    j=read(prior/"authorized-live-attempt.HOLD.json");c=read(prior/"authorized-ruleset-created.HOLD.json")
    need(j["tenants"]==m.TENANTS and j["attempt"]==c["attempt"] and c["sha256"]==m.RULES,"Prior journal mismatch")
    for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256"):need(j[k]==oldmanifest[k],"Prior evidence mismatch")
    old=j["previousRuleset"];new=c["ruleset"]
    need(old!=new and all(re.fullmatch(r"projects/icare-beta-v4/rulesets/[A-Za-z0-9_-]+",n) for n in (old,new)),"Invalid immutable ruleset IDs")
    # Resume only an attempt that stopped before any write gate and recovered.
    attempts=[]
    for folder in operator.glob("r12-final-9e758a7-*"):
        r=folder/"review";a=r/"final-live-attempt.HOLD.json"
        if not a.is_file():continue
        recovery=r/"final-live-recovery.HOLD.json"
        need(recovery.is_file(),"Unreconciled previous attempt; no activation")
        ar,rr=read(a),read(recovery)
        need(all(rr.get(k) is True for k in ("rulesRestored","registryClean","propagationVerified","syntheticConsentOff")),"Previous recovery incomplete")
        need(rr["attempt"]==ar["attempt"] and rr["passedGates"]==[],"A later gate may have completed; reconcile before resuming")
        need(not any((r/n).exists() for n in ("attempt-sync.json","attempt-media.json","live-firebase-sync-evidence.json","live-media-evidence.json","live-browser-evidence.json")),"Write gate already attempted")
        attempts.append((a.stat().st_mtime,folder,ar,rr))
    need(bool(attempts),"No safely recovered read-only attempt found")
    _,checkpoint,ar,rr=max(attempts,key=lambda a:a[0])
    original=checkpoint/"review";repo=checkpoint/"source";impl=repo/IMPL;package=repo/"proposed-f"
    need(cmd(["git","rev-parse","HEAD"],repo).decode().strip()==SOURCE,"Checkpoint source mismatch")
    need(not cmd(["git","status","--porcelain","--untracked-files=no"],repo).strip(),"Tracked source changed")
    op=load(impl/"r12-operational-acceptance.py")
    v=op.master.package.verify_review(original)
    for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256"):need(ar[k]==rr[k]==v[k],"Recovery binding mismatch")
    need(v["sourceCommit"]==SOURCE and v["candidateRulesSHA256"]==m.RULES and ar["previousRuleset"]==old and ar["candidateRuleset"]==new and ar["tenants"]==m.TENANTS,"Unexpected checkpoint scope")
    op.verify_ci(read_json_gh(RUN),json.loads(gh("actions/runs/"+str(RUN)+"/jobs"))["jobs"],SOURCE)
    inputs=checkpoint/"inputs";offline=inputs/"r12-offline-evidence.json"
    meta,raw,z=safe_artifact(ARTIFACT,DIGEST,["r12-offline-evidence.json","r12-dependency-audit.json"])
    z.close();op.verify_artifact_bytes(meta,raw,SOURCE,offline.read_bytes())
    evidence=op.master.check_offline(offline,SOURCE);op.master.check_candidate_files(evidence,v)
    config=batch/"inputs/public-config.json";cfg=read(config)
    need(cfg["projectId"]==m.PROJECT and cfg["authDomain"]==m.PROJECT+".firebaseapp.com","Unexpected Firebase config")
    with zipfile.ZipFile(original/"multi-coach-pages.REVIEW-ONLY.zip") as z:
        worker=z.read("_worker.js")
        need(cfg["apiKey"].encode() in worker and sha(worker.replace(cfg["apiKey"].encode(),b"synthetic-offline-only"))==evidence["individualFileSHA256"]["_worker.js"],"Worker differs from CI")
    # Copy verified release bytes and prior read-only infrastructure receipt into a fresh journal.
    review=work/"review";review.mkdir()
    for name in ("release-review-manifest.json","multi-coach-pages.REVIEW-ONLY.zip","candidate.rules","previous.rules","unscoped-candidate.rules",op.FILES["infrastructure"]):
        shutil.copyfile(original/name,review/name)
    need(op.master.package.verify_review(review)==v,"Copied archive changed")
    op.validate_gate("infrastructure",review/op.FILES["infrastructure"],v)
    # Confirm GitHub approval policy again; retain recent Cloudflare target proof unchanged.
    envpolicy=json.loads(gh("environments/icare-beta-v4-multi"))
    policies=json.loads(gh("environments/icare-beta-v4-multi/deployment-branch-policies"))
    rules=[r for r in envpolicy["protection_rules"] if r["type"]=="required_reviewers"]
    need(envpolicy["can_admins_bypass"] is False and envpolicy["deployment_branch_policy"]["custom_branch_policies"] is True and len(rules)==1 and rules[0]["prevent_self_review"] is False and len(rules[0]["reviewers"])==1 and rules[0]["reviewers"][0]["reviewer"]["login"]=="sunnygfresh-byte" and rules[0]["reviewers"][0]["type"]=="User","Owner policy changed")
    need(policies["total_count"]==1 and len(policies["branch_policies"])==1 and policies["branch_policies"][0]["name"]=="v4-multi-coach-beta-review" and policies["branch_policies"][0]["type"]=="branch","Approval branch policy changed")
    gallery=work/"visual-review";gallery.mkdir()
    _,_,gz=safe_artifact(GALLERY,GALLERY_DIGEST)
    gi=json.loads(gz.read("gallery.json"))
    need(gi["complete"] is True and gi["sourceCommit"]==SOURCE and gi["designSHA256"]==v["designSHA256"] and len(gi["pairs"])==72,"Visual reference gallery mismatch")
    for pair in gi["pairs"]:
        name=pair["reference"];need(sha(gz.read(name))==pair["referenceSHA256"],"Reference screenshot digest mismatch")
        (gallery/name).write_bytes(gz.read(name))
    gz.close();write(gallery/"reference-index.json",gi)
    write(work/"resumed-checkpoint.HOLD.json",{"priorReview":str(original),"sourceCommit":SOURCE,"archiveSHA256":v["archiveSHA256"],"priorRecoverySHA256":sha((original/"final-live-recovery.HOLD.json").read_bytes()),"infrastructure":"retained from prior attempt; refresh before promotion","releaseEligible":False})
    env2=dict(os.environ);env2["ICARE_PYTHON"]=sys.executable
    def admin(url,method="GET",data=None,ok=(200,)):
        token=m.node_text(m.ADC,package).strip()
        for i in range(4):
            code,val=m.request(url,method,token,data,ok=tuple(set(ok+(429,))) if method=="GET" else ok)
            if code!=429:return code,val
            if i<3:time.sleep(2**(i+1))
        raise RuntimeError("Read-only provider API rate limited")
    def active():return admin(m.RULEBASE+m.RELEASE)[1]["rulesetName"]
    def rulebytes(n):
        fs=admin(m.RULEBASE+n)[1]["source"]["files"];need(len(fs)==1,"Rules source count")
        return fs[0]["content"].encode()
    def regempty():return not admin(m.DB+"/"+m.REG.rstrip("/")+"?pageSize=1")[1].get("documents")
    need(admin("https://cloudbilling.googleapis.com/v1/projects/"+m.PROJECT+"/billingInfo")[1]["billingEnabled"] is False,"Billing status not free")
    need(active()==old and regempty(),"Previous recovery not verified; no mutation")
    need(sha(rulebytes(old))==v["previousRulesSHA256"] and sha(rulebytes(new))==m.RULES,"Live rules checksum changed")
    print("2/6: reused verified archive, recovery baseline and previous Cloudflare receipt; no rebuild.",flush=True)
    actors=json.loads(m.node_text(m.META,package,json.dumps(m.TENANTS)))
    need(set(actors)==set(m.ROLES),"Dedicated fixture accounts not verified")
    first=m.decrypt_saved(operator,"iphone-logins.dpapi");second=m.decrypt_saved(operator,"r12-second-synthetic-passwords.dpapi");cloud=m.decrypt_saved(operator,"r12-cloudinary-replacement.dpapi")
    passwords={}
    for name in m.ROLES:
        a=actors[name];passwords[name]=m.saved_password(first,a["email"],a["role"]) or m.saved_password(second,a["email"],a["role"],role_only=name.endswith("B"))
        need(bool(passwords[name]),"Saved synthetic password unavailable")
    creds=m.cloud_values(cloud);need(creds is not None,"Saved Cloudinary credentials unavailable")
    del first,second,cloud
    env2.update(dict(zip(("CLOUDINARY_CLOUD_NAME","CLOUDINARY_API_KEY","CLOUDINARY_API_SECRET"),creds)))
    def signin():
        tokens={}
        for name in m.ROLES:
            a=actors[name]
            _,r=m.request("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+urllib.parse.quote(cfg["apiKey"],safe=""),"POST",data={"email":a["email"],"password":passwords[name],"returnSecureToken":True})
            need(r["localId"]==a["uid"] and isinstance(r["idToken"],str),"Synthetic sign-in identity changed")
            tokens[name]=r["idToken"]
        need(len(set(tokens.values()))==4,"Duplicate token");return tokens
    def propagation(tokens,want):
        for i in range(30):
            ok=True
            for n in ("clientA","clientB"):
                a=actors[n];p="icareV4Tenants/"+a["tenant"]+"/clients/"+a["cid"]+"/privateMediaConsent/client-photo"
                code,_=m.request(m.DB+"/"+p,token=tokens[n],ok=(200,403,404))
                ok=ok and code in want
            if ok:return
            time.sleep(2)
        raise RuntimeError("Rules propagation not verified")
    tokens=signin();propagation(tokens,(403,))
    need(m.request("https://api.cloudinary.com/v1_1/"+creds[0]+"/ping",basic=(creds[1],creds[2]))[1].get("status")=="ok","Cloudinary preflight failed")
    cmd([sys.executable,"-c","from playwright.sync_api import sync_playwright\nwith sync_playwright() as p:\n for e in (p.chromium,p.webkit):\n  b=e.launch();b.close()"],repo,env2,120)
    print("3/6: fresh sign-ins, Cloudinary and browsers verified; prior rollback target receipt retained",flush=True)
    nonce=secrets.token_hex(12);bind={k:v[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")}
    write(review/"final-live-attempt.HOLD.json",{**bind,"attempt":nonce,"previousRuleset":old,"candidateRuleset":new,"tenants":m.TENANTS,"deployment":"NOT EXECUTED"})
    def patch(n):
        r=admin(m.RULEBASE+m.RELEASE,"PATCH",{"release":{"name":m.RELEASE,"rulesetName":n},"updateMask":"rulesetName"})[1];need(r["rulesetName"]==n,"Rules patch mismatch")
    def commit(w):return admin(m.DB+":commit","POST",{"writes":w})
    def regname(t):return "projects/"+m.PROJECT+"/databases/(default)/documents/"+m.REG+t
    restored=clean=propagated=consent_off=False;passed=[]
    try:
        need(active()==old and regempty(),"Concurrent rule or registry change")
        commit([{"update":{"name":regname(t),"fields":{"enabled":{"booleanValue":True},"acceptanceRun":{"stringValue":nonce},"candidateRulesSHA256":{"stringValue":m.RULES}}},"currentDocument":{"exists":False}} for t in m.TENANTS])
        for t in m.TENANTS:need(admin(m.DB+"/"+m.REG+t)[1]["fields"]["acceptanceRun"]["stringValue"]==nonce,"Registry verification failed")
        need(active()==old,"Concurrent rules change");patch(new);need(active()==new,"Candidate activation failed")
        propagation(tokens,(200,404))
        print("4/6: previously verified rules active for two synthetic tenants only",flush=True)
        for gate,mode,name in [("firebase","VERIFY-R12-DEDICATED-SYNTHETIC-READS","r12-live-firebase-read-operator.mjs"),("sync","VERIFY-R12-CREATE-ONLY-SYNTHETIC-SYNC","r12-live-firebase-sync-operator.mjs"),("media","VERIFY-R12-DEDICATED-SYNTHETIC-MEDIA","r12-live-media-operator.mjs")]:
            need(active()==new,"Rules changed during acceptance")
            print("Running "+gate+" exact-candidate acceptance",flush=True)
            if gate in ("sync","media"):write(review/("attempt-"+gate+".json"),{**bind,"gate":gate,"status":"ATTEMPTED; do not blindly retry"})
            # Evaluate exact tracked test source, fixing only the previously proven endpoint typo.
            raw=cmd(["git","show",SOURCE+":"+(IMPL/name).as_posix()],repo)
            need(raw==(impl/name).read_bytes(),"Live test driver differs from pinned source")
            source=m.corrected_read_source(raw) if gate=="firebase" else raw.decode("utf8")
            # Bounded retries only for the read-only billing endpoint, not writes.
            prelude="""const r12fetch=globalThis.fetch;globalThis.fetch=async(url,opts)=>{if(String(url)!=='https://cloudbilling.googleapis.com/v1/projects/icare-beta-v4/billingInfo'||(opts?.method||'GET')!=='GET')return r12fetch(url,opts);for(let i=0;i<4;i++){const r=await r12fetch(url,opts);if(r.status!==429||i===3)return r;await r.body?.cancel();await new Promise(resolve=>setTimeout(resolve,1000*2**(i+1)));}};\n"""
            out=run_gate(["node","--input-type=module","-e",prelude+source,"r12-live-test",mode,review],signin(),impl,env2)
            if gate=="media":
                result=json.loads(out.decode().strip().splitlines()[-1]);op.master.check_live(result,v)
                write(review/op.FILES[gate],{k:result[k] for k in ("scope","sourceCommit","archiveSHA256","candidateRulesSHA256","mediaConsent","deployment","releaseEligible")})
            op.validate_gate(gate,review/op.FILES[gate],v);passed.append(gate)
            print("PASS: "+gate,flush=True)
        print("5/6: authenticated browser and visual capture; progress follows",flush=True)
        b={role:{"email":actors[role+"A"]["email"],"password":passwords[role+"A"]} for role in ("coach","client")}
        b["clientId"]=actors["clientA"]["cid"]
        run_gate([sys.executable,"-u",Path(__file__).resolve(),"--browser-child",review,config,impl,gallery],b,repo,env2,visible=True,timeout=2700)
        op.validate_gate("browser",review/op.FILES["browser"],v);passed.append("browser")
    finally:
        signal.signal(signal.SIGINT,signal.SIG_IGN)
        if hasattr(signal,"SIGBREAK"):signal.signal(signal.SIGBREAK,signal.SIG_IGN)
        print("6/6: restoring previous rules; do not close PowerShell",flush=True)
        try:
            cur=active();need(cur in (old,new),"Concurrent rules change; no overwrite")
            if cur==new:patch(old)
            restored=active()==old and sha(rulebytes(old))==v["previousRulesSHA256"]
        except Exception:print("RECOVERY BLOCKED: rules restoration unconfirmed",flush=True)
        try:
            writes=[]
            for t in m.TENANTS:
                code,doc=admin(m.DB+"/"+m.REG+t,ok=(200,404))
                if code==200:
                    need(doc["fields"]["acceptanceRun"]["stringValue"]==nonce,"Foreign registry entry")
                    writes.append({"delete":regname(t),"currentDocument":{"updateTime":doc["updateTime"]}})
            if writes:commit(writes)
            clean=regempty()
        except Exception:print("RECOVERY BLOCKED: registry cleanup unconfirmed",flush=True)
        try:
            if restored and clean:propagation(signin(),(403,));propagated=active()==old
            consent_off=True
            for n in ("clientA","clientB"):
                a=actors[n]
                for kind in ("client-photo","client-document"):
                    code,doc=admin(m.DB+"/icareV4Tenants/"+a["tenant"]+"/clients/"+a["cid"]+"/privateMediaConsent/"+kind,ok=(200,404))
                    if code==200:consent_off=consent_off and doc["fields"]["granted"]["booleanValue"] is False
        except Exception:consent_off=False
        write(review/"final-live-recovery.HOLD.json",{**bind,"attempt":nonce,"rulesRestored":restored,"registryClean":clean,"propagationVerified":propagated,"syntheticConsentOff":consent_off,"passedGates":passed,"deployment":"NOT EXECUTED","releaseEligible":False})
        print("Recovery: "+("PASS" if restored and clean and propagated and consent_off else "BLOCKED; inspect journal"),flush=True)
    need(restored and clean and propagated and consent_off and passed==["firebase","sync","media","browser"],"Live acceptance or recovery incomplete")
    pairs=gi["pairs"];html=['<!doctype html><meta charset="utf-8"><title>Authenticated R12 design review</title><style>body{font:16px system-ui;margin:24px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pair img{width:100%;height:auto}section{border-top:1px solid #aaa;padding:16px 0}</style><h1>Exact candidate authenticated design review</h1><p>Synthetic account data. Compare layouts; no automated visual approval.</p>']
    for p in pairs:
        k=f"{p['role']}-{p['width']}-{p['theme']}-{p['route']}";after=k+"-authenticated.png";need((gallery/after).is_file(),"Missing authenticated screenshot")
        p["authenticated"]=after;p["authenticatedSHA256"]=sha((gallery/after).read_bytes())
        html.append(f'<section><h2>{k}</h2><div class="pair"><div>Locked reference<img loading="lazy" src="{p["reference"]}"></div><div>Authenticated candidate<img loading="lazy" src="{after}"></div></div></section>')
    (gallery/"index.html").write_text("".join(html),encoding="utf8")
    write(gallery/"authenticated-gallery.HOLD.json",{**bind,"pairs":pairs,"visualParity":"PENDING INDEPENDENT REVIEW","releaseEligible":False})
    write(review/"final-release-readiness.HOLD.json",{**bind,"passedGates":passed,"recovery":"PASS","rollbackTarget":"VERIFIED","rollbackExecution":"NOT TESTED","visualParity":"PENDING INDEPENDENT REVIEW","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED","releaseEligible":False})
    print("LIVE GATES COMPLETE - HOLD FOR VISUAL AND OWNER REVIEW",flush=True)
    print("Open gallery: "+str(gallery/"index.html"),flush=True)
def read_json_gh(run):return json.loads(gh("actions/runs/"+str(run)))
if __name__=="__main__":
    if len(sys.argv)>1 and sys.argv[1]=="--browser-child":
        try:browser_child()
        except Exception as e:print("BLOCKED: browser or capture ("+type(e).__name__+")",file=sys.stderr);sys.exit(1)
    else:
        p=argparse.ArgumentParser();p.add_argument("--batch",type=Path,required=True);p.add_argument("--execute-final-synthetic-acceptance",action="store_true");a=p.parse_args()
        try:main(a.batch,a.execute_final_synthetic_acceptance)
        except KeyboardInterrupt:print("INTERRUPTED: inspect recovery journal. No deployment.",flush=True);sys.exit(1)
        except Exception as e:print("BLOCKED: "+(str(e) if isinstance(e,RuntimeError) else type(e).__name__)+". No deployment.",flush=True);sys.exit(1)
