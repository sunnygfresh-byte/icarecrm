#!/usr/bin/env python3
"""Owner-local, exact-candidate live acceptance. No Pages deployment or release publication."""
import argparse,base64,getpass,hashlib,importlib.util,json,os,re,secrets,shutil,subprocess,sys,time,urllib.request,urllib.error,urllib.parse
from pathlib import Path
PROJECT="icare-beta-v4"
SOURCE="41982ac855a4744eee1239e3541dc732c5c20c2a"
RULES="fbcb08980da453a53884a500da073581ef34e9cb7271e3122072d0afe7b93caa"
TENANTS=["synthetic-1583628dc2a24bdfbb139e1e401cf651-1","synthetic-1583628dc2a24bdfbb139e1e401cf651-2"]
ROLES=("coachA","clientA","coachB","clientB")
SAFE=re.compile(r"synthetic-[A-Za-z0-9_-]{1,89}\Z")
RULEBASE="https://firebaserules.googleapis.com/v1/"
RELEASE="projects/"+PROJECT+"/releases/cloud.firestore"
DB="https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents"
REG="icareR12AcceptanceTenants/"
GATES=("firebase","sync","media","browser")
class Blocked(Exception):pass
def need(x,msg):
    if not x:raise Blocked(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def private(p,obj):
    with p.open("x",encoding="utf8") as f:json.dump(obj,f,indent=2);f.write("\n")
def load(p):
    s=importlib.util.spec_from_file_location("r12op",p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def norm(s):return re.sub(r"[^a-z0-9]","",str(s).lower())
def objects(o):
    if isinstance(o,dict):
        yield {norm(k):v for k,v in o.items()}
        for v in o.values():
            if isinstance(v,(dict,list)):yield from objects(v)
    elif isinstance(o,list):
        for v in o:yield from objects(v)
def saved_password(data,email,role,role_only=False):
    # Dedicated second-pair DPAPI file may contain exactly two role-to-password
    # strings, without email metadata. Only accept this shape for pair B.
    # Fresh Firebase sign-in must still return the independently pinned UID.
    if role_only and role in ("coach","client") and isinstance(data,dict) and set(data)=={"coach","client"} and all(isinstance(v,str) and 0<len(v)<=1024 for v in data.values()):
        return data[role]
    found=[]
    for obj in objects(data):
        for prefix in ("",role):
            e=obj.get(prefix+"email");p=obj.get(prefix+"password")
            if isinstance(e,str) and e.casefold()==email.casefold() and isinstance(p,str) and p:found.append(p)
        if role_only:
            p=obj.get(role+"password")
            e=obj.get(role+"email")
            if isinstance(p,str) and p and (e is None or isinstance(e,str) and e.casefold()==email.casefold()):found.append(p)
            sub=obj.get(role)
            if isinstance(sub,dict):
                sub={norm(k):v for k,v in sub.items()}
                e=sub.get("email");p=sub.get("password")
                if isinstance(p,str) and p and (e is None or isinstance(e,str) and e.casefold()==email.casefold()):found.append(p)
    values=set(found)
    return next(iter(values)) if len(values)==1 else None
def cloud_values(data):
    results=[]
    for o in objects(data):
        c=o.get("cloudinarycloudname") or o.get("cloudname")
        k=o.get("cloudinaryapikey") or o.get("apikey")
        s=o.get("cloudinaryapisecret") or o.get("apisecret")
        if all(isinstance(x,str) and x for x in (c,k,s)):results.append((c,k,s))
    return results[0] if len(set(results))==1 else None
def decrypt_saved(operator,name):
    # Only the three owner-designated test credential files. Windows current-user DPAPI.
    need(name in ("iphone-logins.dpapi","r12-second-synthetic-passwords.dpapi","r12-cloudinary-replacement.dpapi"),"Unknown credential file")
    p=operator/name
    if not p.is_file() or p.is_symlink():return {}
    env=dict(os.environ);env["ICARE_LOCAL_CREDENTIAL_FILE"]=str(p)
    ps="$ErrorActionPreference='Stop';$s=ConvertTo-SecureString ([IO.File]::ReadAllText($env:ICARE_LOCAL_CREDENTIAL_FILE).Trim());$p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p))}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p);$s.Dispose()}"
    r=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",ps],env=env,capture_output=True,timeout=30)
    if r.returncode!=0:return {}
    try:return json.loads(r.stdout.decode("utf-8-sig"))
    except (ValueError,UnicodeError):return {}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**k):return None
def request(url,method="GET",token=None,data=None,basic=None,ok=(200,)):
    need(url.startswith(("https://firebaserules.googleapis.com/","https://firebase.googleapis.com/","https://cloudbilling.googleapis.com/","https://firestore.googleapis.com/","https://identitytoolkit.googleapis.com/","https://api.cloudinary.com/")),"Unexpected provider host")
    h={"Content-Type":"application/json"}
    if token:h["Authorization"]="Bearer "+token
    if basic:h["Authorization"]="Basic "+base64.b64encode((basic[0]+":"+basic[1]).encode()).decode()
    q=urllib.request.Request(url,method=method,headers=h,data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.build_opener(NoRedirect).open(q,timeout=25) as r:
            code=r.status;raw=r.read(2_000_001)
    except urllib.error.HTTPError as e:
        code=e.code;raw=b""
    need(code in ok,"Provider returned HTTP "+str(code))
    need(len(raw)<=2_000_000,"Provider response too large")
    return code,json.loads(raw) if raw else {}
# Metadata only from exact selected synthetic accounts; output captured privately by parent.
META=r"""
import assert from 'node:assert/strict';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
const project='icare-beta-v4',credential=applicationDefault(),app=initializeApp({projectId:project,credential});
try{
 const db=getFirestore(app),auth=getAuth(app),actors={};
 const safe=x=>typeof x==='string'&&/^synthetic-[A-Za-z0-9_-]{1,89}$/.test(x);
 assert((await db.collection('icareR12AcceptanceTenants').limit(1).get()).empty);
 const tenants=JSON.parse(process.argv[1]);assert.equal(tenants.length,2);
 for(const [i,tenant] of tenants.entries()){
  assert(safe(tenant));const suffix=i===0?'A':'B';
  const docs=await db.collection('icareV4Identities').where('tenantId','==',tenant).limit(3).get();
  assert.equal(docs.size,2);const rows=docs.docs.map(d=>({...d.data(),uid:d.id}));
  assert.deepEqual(rows.map(a=>a.role).sort(),['client','coach']);
  const root=db.collection('icareV4Tenants').doc(tenant),client=rows.find(a=>a.role==='client');
  const a=(await root.collection('accounts').doc(client.uid).get()).data();
  assert(a?.uid===client.uid&&a.status==='active'&&safe(a.clientId));
  const cid=a.clientId,p=root.collection('clients').doc(cid);
  const [roster,indexes,roots,profile,permissions,communication,reverse,photo,document]=await Promise.all([
   root.collection('accounts').limit(2).get(),root.collection('clientAccountIndex').limit(2).get(),root.collection('clients').listDocuments(),
   p.collection('profile').doc('current').get(),p.collection('permissions').doc('current').get(),p.collection('communicationAccess').doc('current').get(),root.collection('clientAccountIndex').doc(cid).get(),p.collection('privateMediaConsent').doc('client-photo').get(),p.collection('privateMediaConsent').doc('client-document').get()]);
  assert(roster.size===1&&indexes.size===1&&roots.length===1&&roots[0].id===cid);
  assert(reverse.data()?.uid===client.uid&&reverse.data()?.clientId===cid);
  assert(profile.data()?.clientId===cid&&/^Synthetic\b/i.test(profile.data()?.displayName||''));
  for(const f of ['viewProfile','viewPrograms','viewWorkouts','viewCalendar','logTraining','viewProgress','viewCheckins','submitCheckins','recordMeasurements','viewNutrition','logNutrition','requestAppointment','viewSharedNotes','submitNotes','uploadPhotos','viewPhotos','uploadDocuments','viewResources'])assert.equal(permissions.data()?.[f],true);
  assert(communication.data()?.read===true&&communication.data()?.send===true);
  assert([photo,document].every(d=>!d.exists||d.data().granted===false));
  for(const row of rows){
   assert(safe(row.uid)&&row.status==='active'&&row.tenantId===tenant);
   const u=await auth.getUser(row.uid);assert(u.emailVerified&&!u.disabled&&u.email);
   actors[row.role+suffix]={uid:row.uid,tenant,role:row.role,email:u.email,cid};
  }
 }
 assert.equal(new Set(Object.values(actors).map(a=>a.uid)).size,4);
 process.stdout.write(JSON.stringify(actors));
}finally{await deleteApp(app);}
"""
ADC="import {applicationDefault} from 'firebase-admin/app';process.stdout.write((await applicationDefault().getAccessToken()).access_token)"
def node_text(code,cwd,*args):
    r=subprocess.run(["node","--input-type=module","-e",code,*args],cwd=cwd,capture_output=True,timeout=120)
    need(r.returncode==0,"Local Firebase administrator read failed")
    return r.stdout.decode()
def valid_evidence(m,e,p):
    need(m["sourceCommit"]==SOURCE and m["candidateRulesSHA256"]==RULES and m["targetProject"]==PROJECT and m["status"]=="HOLD" and m["releaseEligible"] is False,"Candidate is not the authorized exact scoped package")
    for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256","previousRulesSHA256"):
        need(e[k]==m[k] and p[k]==m[k],"Evidence does not match exact candidate")
    need(e.get("releaseEligible") is False and len(e.get("suites",[]))==8 and all(s.get("status")=="PASS" and s.get("rulesSHA256")==RULES for s in e["suites"]),"Eight scoped suites required")
    need(p.get("selectedSyntheticTenants")==TENANTS and p.get("verifiedSyntheticAccounts")==4 and p.get("verifiedSyntheticTenants")==2 and p.get("registryEmpty") is True and p.get("missingPermissions")==[] and p.get("releaseEligible") is False,"Selected tenant preflight not complete")
def verify_retry(review,m):
    j=read(review/"authorized-live-attempt.HOLD.json")
    r=read(review/"authorized-live-recovery.HOLD.json")
    for k in ("sourceCommit","candidateRulesSHA256","archiveSHA256"):
        need(j[k]==m[k] and r[k]==m[k],"Retry evidence belongs to another package")
    need(j["tenants"]==TENANTS and j["attempt"]==r["attempt"] and j["previousRuleset"]==r["previousRuleset"],"Recovery journal mismatch")
    need(r["rulesRestored"] is True and r["registryClean"] is True and r["passedGates"]==[],"Previous run did not stop at its first read gate with verified recovery")
    need(j["deployment"]=="NOT EXECUTED" and r["deployment"]=="NOT EXECUTED" and r["releaseEligible"] is False,"Unexpected previous deployment claim")
    for n in ("attempt-sync.json","attempt-media.json","live-firebase-read-evidence.json","live-firebase-sync-evidence.json","live-media-evidence.json","live-browser-evidence.json","authorized-live-summary.HOLD.json"):
        need(not (review/n).exists(),"A later gate or write attempt exists; reconcile manually")
    return j["previousRuleset"]
def corrected_read_source(raw):
    need(hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()=="5af5ddfed6d9d398d54bab887c0332f08242e29c","Pinned read operator source differs")
    text=raw.decode("utf8")
    wrong="https://firebase.googleapis.com/v1/projects/"
    right="https://firebaserules.googleapis.com/v1/projects/"
    need(text.count(wrong)==1,"Unexpected final rules API anchor")
    return text.replace(wrong,right,1)
def recover_existing_candidate(batch,manifest,old):
    # Every retained attempt must have clean recovery and no later write gate.
    candidates=set()
    for journal in batch.glob("r12-scoped-*/review/authorized-live-attempt.HOLD.json"):
        folder=journal.parent
        need(verify_retry(folder,manifest)==old,"Prior attempt recovery baseline differs")
        marker=folder/"authorized-ruleset-created.HOLD.json"
        if marker.exists():
            j=read(journal);v=read(marker)
            need(v["attempt"]==j["attempt"] and v["sha256"]==RULES and re.fullmatch(r"projects/icare-beta-v4/rulesets/[A-Za-z0-9_-]+",v["ruleset"]),"Prior immutable ruleset marker mismatch")
            candidates.add(v["ruleset"])
    need(len(candidates)==1,"Expected one previously verified candidate ruleset; do not create another")
    return next(iter(candidates))
def safe_gate_diagnostic(raw):
    # Do not print raw child output: only a fixed vocabulary from reviewed tests.
    text=raw.decode("utf8",errors="replace")
    stages=("live environment preflight","synthetic account verification","identity and account isolation","recheck active candidate rules",*( "synthetic record authorization "+p for p in ("profile","contact","programs","workouts","calendar","trainingLogs","messages","checkins","checkinReviews","measurements","nutritionLogs","appointmentRequests","sharedNotes")))
    for stage in stages:
        for typ in ("AssertionError","TypeError","Error","SyntaxError","ReferenceError","AbortError","TimeoutError"):
            if "BLOCKED at "+stage+" ("+typ+")" in text:return stage+" ("+typ+")"
    return "No recognized safe child diagnostic"
def main():
    a=argparse.ArgumentParser();a.add_argument("--batch",type=Path,required=True);a.add_argument("--review",type=Path,required=True);a.add_argument("--execute-authorized-scoped-acceptance",action="store_true");a.add_argument("--retry-after-read-failure",action="store_true");a=a.parse_args()
    need(a.execute_authorized_scoped_acceptance,"Explicit owner-authorized scoped acceptance required")
    need(os.name=="nt" and not os.getenv("FIRESTORE_EMULATOR_HOST") and not os.getenv("FIREBASE_AUTH_EMULATOR_HOST"),"Use authorized Windows live operator, not emulator")
    batch=a.batch.resolve();review=a.review.resolve();operator=batch.parent;root=batch/"source";package=root/"proposed-f";impl=package/"multi-coach-review/implementation"
    need(operator.name=="private-beta-operator" and batch.name.startswith("r12-41982ac-") and batch in review.parents and review.name=="review" and review.parent.name.startswith("r12-scoped-"),"Unexpected private review location")
    op=load(impl/"r12-operational-acceptance.py");m=op.master.package.verify_review(review)
    e=read(review/"scoped-rules-emulator-evidence.json");p=read(review/"live-activation-prerequisites.HOLD.json")
    valid_evidence(m,e,p)
    need(op.master.current_source()==SOURCE,"Wrong source commit")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=root).strip(),"Tracked source changed")
    offline=batch/"inputs/r12-offline-evidence.json";op.master.check_candidate_files(op.master.check_offline(offline,SOURCE),m)
    op.verify_infrastructure(read(review.parent/"prior-read-only-infrastructure-evidence.json"),m)
    config=batch/"inputs/public-config.json";cfg=read(config)
    need(set(cfg)=={"apiKey","appId","authDomain","projectId"} and cfg["projectId"]==PROJECT and cfg["authDomain"]==PROJECT+".firebaseapp.com","Wrong public config")
    import zipfile
    with zipfile.ZipFile(review/"multi-coach-pages.REVIEW-ONLY.zip") as z:need(all(cfg[k].encode() in z.read("client.js") for k in ("apiKey","appId")),"Public config differs from packaged browser")
    journal=review/"authorized-live-attempt.HOLD.json"
    previous_retry=verify_retry(review,m) if a.retry_after_read_failure else None
    if previous_retry is None:
        need(not journal.exists() and not any((review/n).exists() for n in ("live-firebase-read-evidence.json","live-firebase-sync-evidence.json","live-media-evidence.json","live-browser-evidence.json")),"Previous attempt exists; reconcile before retry")
    print("1/6 PASS: exact approved scoped package and selected tenant evidence.",flush=True)
    def adc():return node_text(ADC,package).strip()
    def admin(url,method="GET",data=None,ok=(200,)):return request(url,method,adc(),data,ok=ok)
    def active():return admin(RULEBASE+RELEASE)[1]["rulesetName"]
    def ruleset(name):
        need(re.fullmatch(r"projects/icare-beta-v4/rulesets/[A-Za-z0-9_-]+",name),"Unexpected ruleset")
        r=admin(RULEBASE+name)[1]["source"]["files"];need(len(r)==1,"Unexpected rule source inventory");return r[0]
    need(admin("https://firebase.googleapis.com/v1beta1/projects/"+PROJECT)[1]["projectId"]==PROJECT,"Wrong project")
    need(admin("https://cloudbilling.googleapis.com/v1/projects/"+PROJECT+"/billingInfo")[1]["billingEnabled"] is False,"Billing must be disabled")
    old=active();oldfile=ruleset(old);need(sha(oldfile["content"].encode())==m["previousRulesSHA256"],"Live recovery baseline changed")
    actors=json.loads(node_text(META,package,json.dumps(TENANTS)))
    need(set(actors)==set(ROLES),"Four exact test accounts required")
    print("2/6 PASS: current rules, free billing, and exact two synthetic rosters and permissions.",flush=True)
    # Verify browser runtimes before changing a live ruleset.
    smoke="from playwright.sync_api import sync_playwright\nwith sync_playwright() as p:\n for e in (p.chromium,p.webkit):\n  b=e.launch();b.close()"
    r=subprocess.run([sys.executable,"-c",smoke],capture_output=True,timeout=120)
    need(r.returncode==0,"Chromium/WebKit runtime unavailable in this Python; install isolated Playwright before activation")
    first=decrypt_saved(operator,"iphone-logins.dpapi");second=decrypt_saved(operator,"r12-second-synthetic-passwords.dpapi");cloud=decrypt_saved(operator,"r12-cloudinary-replacement.dpapi")
    passwords={}
    for name in ROLES:
        actor=actors[name];role=actor["role"]
        password=saved_password(first,actor["email"],role) or saved_password(second,actor["email"],role,role_only=name.endswith("B"))
        if password is None:
            need(not name.endswith("B"),"Saved second-pair credential structure still unrecognized for "+name+"; no rules activated")
            need(sys.stdin.isatty(),"Use local interactive PowerShell for masked credential input")
            password=getpass.getpass("Enter existing "+name+" synthetic password (masked): ")
        need(bool(password),"Missing synthetic password")
        passwords[name]=password
    c=cloud_values(cloud)
    if c is None:
        need(sys.stdin.isatty(),"Use local interactive PowerShell for masked provider input")
        c=(input("Cloudinary cloud name: ").strip(),getpass.getpass("Replacement Cloudinary API key: "),getpass.getpass("Replacement Cloudinary API secret: "))
    del first,second,cloud
    need(re.fullmatch(r"[A-Za-z0-9_-]{1,100}",c[0]) and re.fullmatch(r"[0-9]{4,40}",c[1]) and 8<=len(c[2])<=256 and not any(ord(ch)<32 for ch in c[2]),"Invalid replacement Cloudinary binding format")
    def signin():
        tokens={}
        for name in ROLES:
            actor=actors[name]
            try:
                _,v=request("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+urllib.parse.quote(cfg["apiKey"],safe=""),"POST",data={"email":actor["email"],"password":passwords[name],"returnSecureToken":True})
                need(v.get("localId")==actor["uid"] and isinstance(v.get("idToken"),str),"Returned identity mismatch")
                tokens[name]=v["idToken"]
            except Blocked:raise Blocked("Fresh sign-in failed for "+name+"; no password was printed")
        need(len(set(tokens.values()))==4,"Duplicate fresh tokens");return tokens
    tokens=signin()
    _,pong=request("https://api.cloudinary.com/v1_1/"+c[0]+"/ping",basic=(c[1],c[2]))
    need(pong.get("status")=="ok","Cloudinary credential ping failed")
    print("3/6 PASS: four fresh synthetic sign-ins, replacement Cloudinary authentication, browser runtime.",flush=True)
    # Retain the previous attempt and recovery journal unchanged. Retry in a new
    # private evidence directory only after current baseline and credentials pass.
    if previous_retry is not None:
        need(old==previous_retry,"Previous restored ruleset identity changed")
        new_parent=batch/("r12-scoped-retry-"+secrets.token_hex(6));new_parent.mkdir()
        new_review=new_parent/"review";new_review.mkdir()
        for n in ("release-review-manifest.json","candidate.rules","previous.rules","multi-coach-pages.REVIEW-ONLY.zip","scoped-rules-emulator-evidence.json","live-activation-prerequisites.HOLD.json"):
            shutil.copyfile(review/n,new_review/n)
        shutil.copyfile(review.parent/"prior-read-only-infrastructure-evidence.json",new_parent/"prior-read-only-infrastructure-evidence.json")
        need(op.master.package.verify_review(new_review)==m,"Retry archive mismatch")
        review=new_review;journal=review/"authorized-live-attempt.HOLD.json"
        print("Preserved prior recovery evidence. New private retry folder: "+str(review),flush=True)
    # Reuse the already-created immutable ruleset, never create a duplicate on retry.
    existing=None
    if previous_retry is not None:
        existing=recover_existing_candidate(batch,m,old)
        need(sha(ruleset(existing)["content"].encode())==RULES,"Previously created ruleset content differs")
        print("PASS: previously created immutable candidate ruleset verified for reuse.",flush=True)
    raw_read=subprocess.check_output(["git","show",SOURCE+":proposed-f/multi-coach-review/implementation/r12-live-firebase-read-operator.mjs"],cwd=root)
    corrected_read=corrected_read_source(raw_read)
    print("PASS: exact read operator verified; final release API endpoint corrected.",flush=True)
    # The previous ruleset is immutable and verified. Journal before the first mutation.
    need(active()==old,"Live rules changed since preflight")
    nonce=secrets.token_hex(12)
    j={"scope":"two dedicated synthetic tenants only","sourceCommit":SOURCE,"candidateRulesSHA256":RULES,"archiveSHA256":m["archiveSHA256"],"previousRuleset":old,"tenants":TENANTS,"attempt":nonce,"status":"ATTEMPTED; reconcile if recovery evidence absent","deployment":"NOT EXECUTED"}
    private(journal,j)
    new=None;registry_attempted=False;passed=[];restored=False;registry_clean=False
    def patch(name):
        _,v=admin(RULEBASE+RELEASE,"PATCH",{"release":{"name":RELEASE,"rulesetName":name},"updateMask":"rulesetName"})
        need(v.get("rulesetName")==name,"Rules release response mismatch")
    def reg_path(t):return REG+t
    def reg_name(t):return "projects/"+PROJECT+"/databases/(default)/documents/"+reg_path(t)
    def commit(writes):return admin(DB+":commit","POST",{"writes":writes})[1]
    def ensure_propagation(tokens,want):
        path="icareV4Tenants/"+actors["clientA"]["tenant"]+"/clients/"+actors["clientA"]["cid"]+"/privateMediaConsent/client-photo"
        for i in range(30):
            code,_=request(DB+"/"+path,token=tokens["clientA"],ok=(200,403,404))
            if code in want:return
            time.sleep(2)
        raise Blocked("Firestore rule propagation not confirmed")
    stage="candidate ruleset selection"
    try:
        if existing:
            new=existing
        else:
            candidate=(review/"candidate.rules").read_bytes().decode("utf8")
            _,v=admin(RULEBASE+"projects/"+PROJECT+"/rulesets","POST",{"source":{"files":[{"name":oldfile["name"],"content":candidate}]}})
            new=v["name"]
        need(sha(ruleset(new)["content"].encode())==RULES,"Selected ruleset content differs")
        private(review/"authorized-ruleset-created.HOLD.json",{"ruleset":new,"sha256":RULES,"attempt":nonce})
        stage="registry empty check"
        need(active()==old,"Concurrent rules change")
        _,registry=admin(DB+"/"+REG[:-1]+"?pageSize=1")
        need(not registry.get("documents"),"Registry no longer empty")
        stage="create scoped registry"
        registry_attempted=True
        commit([{"update":{"name":reg_name(t),"fields":{"enabled":{"booleanValue":True},"acceptanceRun":{"stringValue":nonce},"candidateRulesSHA256":{"stringValue":RULES}}},"currentDocument":{"exists":False}} for t in TENANTS])
        for t in TENANTS:
            _,doc=admin(DB+"/"+reg_path(t));need(doc["fields"]["acceptanceRun"]["stringValue"]==nonce and doc["fields"]["enabled"]["booleanValue"] is True,"Registry create verification failed")
        need(active()==old,"Concurrent rules change before activation")
        stage="activate verified scoped ruleset"
        patch(new);need(active()==new,"Candidate is not active")
        stage="wait for scoped rule propagation"
        ensure_propagation(tokens,(200,404))
        print("4/6 PASS: scoped rules activated, exactly two registered test tenants.",flush=True)
        env=dict(os.environ);env["ICARE_PYTHON"]=sys.executable
        env.update(dict(zip(("CLOUDINARY_CLOUD_NAME","CLOUDINARY_API_KEY","CLOUDINARY_API_SECRET"),c)))
        for gate in GATES:
            stage=gate+" acceptance"
            need(active()==new,"Concurrent rules change during acceptance")
            print("5/6 Running "+gate+" acceptance...",flush=True)
            payload={"coach":{"email":actors["coachA"]["email"],"password":passwords["coachA"]},"client":{"email":actors["clientA"]["email"],"password":passwords["clientA"]},"clientId":actors["clientA"]["cid"]} if gate=="browser" else signin()
            if gate in ("sync","media"):private(review/("attempt-"+gate+".json"),{"sourceCommit":SOURCE,"archiveSHA256":m["archiveSHA256"],"candidateRulesSHA256":RULES,"gate":gate,"status":"ATTEMPTED; reconcile before retry"})
            command=[sys.executable,str(impl/"r12-master-operator.py"),"verify-"+gate,"--offline-evidence",str(offline),"--review-dir",str(review)]
            if gate=="browser":command+=["--public-config",str(config)]
            # Only the read-only test driver changes. Candidate archive, rules,
            # domain module and tracked checkout remain exact. Node evaluates
            # the reviewed source with its original relative imports.
            if gate=="firebase":
                command=["node","--input-type=module","-e",corrected_read,"r12-read-operator","VERIFY-R12-DEDICATED-SYNTHETIC-READS",str(review)]
            r=subprocess.run(command,cwd=impl if gate=="firebase" else root,env=env,input=json.dumps(payload).encode(),capture_output=True,timeout=3600)
            del payload
            if r.returncode!=0:
                diagnostic=safe_gate_diagnostic(r.stderr) if gate=="firebase" else "No recognized safe child diagnostic"
                private(review/("blocked-"+gate+".HOLD.json"),{"gate":gate,"diagnostic":diagnostic,"sourceCommit":SOURCE,"candidateRulesSHA256":RULES,"releaseEligible":False})
                print("Safe diagnostic: "+diagnostic,flush=True)
                raise Blocked(gate+" acceptance blocked; no raw provider or credential output retained")
            op.validate_gate(gate,review/op.FILES[gate],m);passed.append(gate)
            print("PASS: "+gate+" exact-candidate evidence.",flush=True)
    except BaseException as exc:
        print("Stopped at: "+stage+" ("+type(exc).__name__+").",flush=True)
        raise
    finally:
        print("6/6 Restoring verified previous rules and removing only this run's registry entries...",flush=True)
        try:
            current=active()
            if new and current==new:patch(old)
            else:need(current==old,"Unexpected concurrent rules change; will not overwrite it")
            need(active()==old and sha(ruleset(old)["content"].encode())==m["previousRulesSHA256"],"Recovery rules not confirmed")
            restored=True
        except Exception:print("RECOVERY BLOCKED: live rules require owner inspection; recovery journal retained.",flush=True)
        try:
            if registry_attempted:
                writes=[]
                for t in TENANTS:
                    code,doc=admin(DB+"/"+reg_path(t),ok=(200,404))
                    if code==404:continue
                    need(doc.get("fields",{}).get("acceptanceRun",{}).get("stringValue")==nonce,"Registry entry not owned by this attempt")
                    writes.append({"delete":reg_name(t),"currentDocument":{"updateTime":doc["updateTime"]}})
                if writes:commit(writes)
            registry_clean=all(admin(DB+"/"+reg_path(t),ok=(200,404))[0]==404 for t in TENANTS)
        except Exception:print("RECOVERY BLOCKED: registry cleanup requires owner inspection.",flush=True)
        if restored and registry_clean:
            try:ensure_propagation(signin(),(403,))
            except Exception:restored=False
        private(review/"authorized-live-recovery.HOLD.json",{"sourceCommit":SOURCE,"candidateRulesSHA256":RULES,"archiveSHA256":m["archiveSHA256"],"previousRuleset":old,"attempt":nonce,"rulesRestored":restored,"registryClean":registry_clean,"passedGates":passed,"deployment":"NOT EXECUTED","releaseEligible":False})
        print("Recovery: "+("PASS" if restored and registry_clean else "BLOCKED; inspect journal"),flush=True)
    need(restored and registry_clean and passed==list(GATES),"Live batch or recovery incomplete")
    private(review/"authorized-live-summary.HOLD.json",{"sourceCommit":SOURCE,"candidateRulesSHA256":RULES,"archiveSHA256":m["archiveSHA256"],"passedGates":passed,"liveRulesRestored":True,"registryClean":True,"manualVisualParity":"PENDING independent review","cloudflareRollbackExecution":"NOT TESTED","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED","releaseEligible":False})
    print("LIVE ACCEPTANCE COMPLETE - HOLD. Previous rules restored; test records/media retained in synthetic scope. No Pages deployment or release publication.",flush=True)
if __name__=="__main__":
    try:main()
    except Blocked as ex:print("BLOCKED: "+str(ex),file=sys.stderr);sys.exit(1)
    except (Exception,KeyboardInterrupt):print("BLOCKED: local execution interrupted or provider check failed; inspect recovery journal. No deployment performed.",file=sys.stderr);sys.exit(1)
