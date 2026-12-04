#!/usr/bin/env python3
"""Private synthetic-tenant-scoped review derivation and exact emulator acceptance.
Never activates rules, writes live data, publishes or deploys. Original package retained.
"""
import argparse,hashlib,importlib.util,json,os,re,shutil,subprocess,sys,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
SOURCE="41982ac855a4744eee1239e3541dc732c5c20c2a"
REGISTRY="icareR12AcceptanceTenants"
TENANT="  match /icareV4Tenants/{tenantId} {"
REGISTRY_RULE="  match /icareR12AcceptanceTenants/{tenantId} { allow read, write: if false; }\n"
SCOPE_HELPER="""\n  function r12AcceptanceEnabled() {
   let p = /databases/$(database)/documents/icareR12AcceptanceTenants/$(tenantId);
   return exists(p) && get(p).data.get('enabled',false) == true;
  }
"""
def need(x,message):
    if not x:raise RuntimeError(message)
def sha(data):return hashlib.sha256(data).hexdigest()
def exact(s,a,b,label="reviewed rule section"):
    count=s.count(a)
    need(count==1,"Unexpected rule transformation anchor: "+label+" (count "+str(count)+")")
    return s.replace(a,b,1)
def read(p):return p.read_bytes().decode("utf8")
def write(p,data):
    with p.open("xb") as f:f.write(data)
def obj(p,value):write(p,(json.dumps(value,indent=2,sort_keys=True)+"\n").encode())
def load(name,p):
    spec=importlib.util.spec_from_file_location(name,p);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
def components(impl):
    fragment=read(impl/"r12-media-consent.rules.fragment")
    stage=(impl/"stage-r12-record-edits.mjs").read_text(encoding="utf8")
    helpers=re.search(r"const helpers=\x60(.*?)\x60;\s*tenantRules=exact",stage,re.S)
    need(helpers is not None and "function r12Update" in helpers[1],"Record helper template not found")
    return fragment,helpers[1]
def derive(previous,fragment,helpers):
    need(previous.count(TENANT)==1 and REGISTRY not in previous and "r12Managed(" not in previous and "privateMediaConsent" not in previous,"Prior rules already contain or lack expected boundary")
    # Reproduce the two pinned build-stage transformations, no other diff accepted.
    # The real Firebase rules also contain an older workspace namespace.
    # Only the unique multi-tenant section is eligible for modification.
    idx=previous.index(TENANT)
    prefix,tail=previous[:idx],previous[idx:]
    anchor="  match /clients/{cid}/permissions/current {"
    need(previous.rfind(anchor)>=idx,"Original build did not target the multi-tenant section")
    tail=exact(tail,anchor,fragment+anchor,"multi-tenant permissions")
    tail=exact(tail,"  match /clients/{cid}/programs/",helpers+"  match /clients/{cid}/programs/","multi-tenant programs helper insertion")
    for group,param in (("programs","assignmentId"),("workouts","workoutId"),("calendar","eventId")):
        head="match /clients/{cid}/"+group+"/{"+param+"} {"
        m=re.search("("+re.escape(head)+r"[^}]*?)allow create, update: if coach\(\);",tail)
        need(m is not None,"Legacy managed group anchor not found: "+group)
        cal=str(group=="calendar").lower()
        tail=exact(tail,m[0],m[1]+"allow create: if coach() && r12Create(cid,"+cal+");\n   allow update: if coach() && r12Update(cid,"+cal+");")
    return prefix+tail
def scoped(previous,candidate,fragment,helpers):
    reconstructed=derive(previous,fragment,helpers)
    if reconstructed!=candidate:
        offset=next((i for i,(a,b) in enumerate(zip(reconstructed,candidate)) if a!=b),min(len(reconstructed),len(candidate)))
        raise RuntimeError("Actual candidate differs from reviewed transformations at character "+str(offset)+"; no scope derivation")
    consent=exact(fragment,"allow get: if supported()","allow get: if r12AcceptanceEnabled() && supported()","consent read")
    consent=exact(consent,"allow create, update: if supported()","allow create, update: if r12AcceptanceEnabled() && supported()","consent write")
    idx=candidate.index(TENANT)
    prefix,result=candidate[:idx],candidate[idx:]
    result=exact(result,fragment,consent,"multi-tenant consent fragment")
    result=exact(result,TENANT,TENANT+SCOPE_HELPER,"multi-tenant scope helper")
    for group,cal in (("programs","false"),("workouts","false"),("calendar","true")):
        # Use exact anchored collection blocks (programs and workouts share expressions).
        anchor="match /clients/{cid}/"+group+"/"
        need(result.count(anchor)==1,"Unexpected multi-tenant "+group+" section count")
        start=result.index(anchor)
        end=result.index("\n  match /",start)
        block=result[start:end]
        for op in ("Create","Update"):
            a="coach() && r12"+op+"(cid,"+cal+")"
            block=exact(block,a,"coach() && (!r12AcceptanceEnabled() || r12"+op+"(cid,"+cal+"))",group+" "+op+" policy")
        result=result[:start]+block+result[end:]
    return prefix+REGISTRY_RULE+result
def exercise(impl,package,work,previous,new,helper):
    env=helper.isolated_npm_config(work,helper.clean_env())
    cli=package/"node_modules/firebase-tools/lib/bin/firebase.js"
    need(cli.is_file() and shutil.which("java") and shutil.which("node"),"Existing Node, Java or Firebase emulator dependencies missing")
    evidence=[]
    def run(i,name,project,source,args):
        need(project.startswith("demo-"),"Demo project required")
        port=helper.available_loopback_port()
        folder=work/("suite-"+str(i));folder.mkdir()
        rules=folder/"scoped.rules";write(rules,new.encode())
        old=folder/"previous.rules";write(old,previous.encode())
        cfg=folder/"firebase.json";obj(cfg,{"firestore":{"rules":"scoped.rules"},"emulators":{"firestore":{"host":"127.0.0.1","port":port},"ui":{"enabled":False},"singleProjectMode":True}})
        path=folder/name
        adapted=source(port);write(path,adapted)
        argv=["node",str(path),str(package/"package.json"),*([str(old),str(rules)] if args=="comparison" else [str(rules)])]
        if os.name=="nt":
            need(all(not any(c in a for c in '%!&|<>^"\r\n') for a in argv),"Unsafe Windows emulator path")
            command=subprocess.list2cmdline(argv)
        else:
            import shlex
            command=shlex.join(argv)
        print(str(i)+"/8 "+name+" (local port "+str(port)+")",flush=True)
        r=subprocess.run(["node",str(cli),"emulators:exec","--project",project,"--config",str(cfg),"--only","firestore",command],cwd=folder,env=env,capture_output=True,timeout=600)
        write(folder/"test.log",r.stdout+b"\n--- STDERR ---\n"+r.stderr)
        need(r.returncode==0,"Emulator suite failed: "+name+"; log: "+str(folder/"test.log"))
        evidence.append({"name":name,"project":project,"testSHA256":sha(adapted),"rulesSHA256":sha(new.encode()),"status":"PASS"})
        print("PASS",flush=True)
    for i,(name,project) in enumerate(helper.RULE_SUITES,1):
        original=(impl/name).read_bytes()
        def adapt(port,original=original,name=name):
            data=helper.port_only_test(original,name,port)
            if name in ("test-r12-consent-rules.cjs","test-r12-record-rules.cjs"):
                need(data.count(b" try{")==1,"Synthetic fixture registration anchor mismatch")
                data=data.replace(b" try{",b" try{\n  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'icareR12AcceptanceTenants/tenant-a'),{enabled:true}));",1)
            return data
        run(i,name,project,adapt,"regression")
    run(8,"test-r12-scoped-compatibility.cjs","demo-icare-r12-scoped-compatibility",lambda port:(HERE/"test-r12-scoped-compatibility.cjs").read_bytes(),"comparison")
    return evidence
def fixture():
    impl=HERE; package=HERE.parents[1]
    previous=subprocess.check_output(["node","--input-type=module","-e","import {multiCoachRules} from './multi-coach-review/rules.mjs';process.stdout.write(await multiCoachRules());"],cwd=package).decode()
    fragment,helpers=components(impl)
    # Match the actual legacy + multi-tenant structure; preserve legacy bytes.
    legacy=read(package/"production-candidate/firestore-v4.rules.fragment").replace("__V4_REVIEWED_COACH_UID__","legacy-fixture-coach")
    need(TENANT not in legacy,"Unexpected legacy fixture tenant scope")
    idx=previous.index(TENANT)
    previous=previous[:idx]+"  "+legacy+"\n"+previous[idx:]
    idx=previous.index(TENANT)
    prefix=previous[:idx]
    candidate=derive(previous,fragment,helpers)
    need(candidate[:candidate.index(TENANT)]==prefix,"Legacy source was modified")
    new=scoped(previous,candidate,fragment,helpers)
    need(new[:new.index(TENANT)]==prefix+REGISTRY_RULE,"Legacy scope was modified")
    need(new.count("r12AcceptanceEnabled()")==9,"Unexpected scoped policy count")
    try:scoped(previous,candidate+"\n// unexpected",fragment,helpers)
    except RuntimeError:pass
    else:raise RuntimeError("Unexpected candidate diff accepted")
    with tempfile.TemporaryDirectory(prefix="r12-scope-fixture-") as temp:
        exercise(impl,package,Path(temp),previous,new,load("helper",HERE/"r12-local-release-batch.py"))
    print("PASS: scoped candidate fixture comparison, seven regressions, no provider access.")
def local(batch):
    batch=batch.resolve();need(batch.parent.name=="private-beta-operator" and batch.name.startswith("r12-41982ac-"),"Expected existing private batch")
    repo=batch/"source";impl=repo/"proposed-f/multi-coach-review/implementation";package=repo/"proposed-f";review=batch/"review"
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=repo,text=True).strip()==SOURCE,"Wrong source")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=repo).strip(),"Tracked source changed")
    op=load("op",impl/"r12-operational-acceptance.py")
    manifest=op.master.package.verify_review(review)
    need(manifest["sourceCommit"]==SOURCE,"Wrong review source")
    status=json.loads((batch/"local-release-status.HOLD.json").read_text())
    need(status["status"]=="HOLD" and status["releaseEligible"] is False and status["sourceCommit"]==SOURCE,"Wrong batch status")
    for k in ("archiveSHA256","candidateRulesSHA256","previousRulesSHA256","designSHA256"):need(status[k]==manifest[k],"Previous preparation mismatch")
    need(status["checks"]["exact candidate rules compatibility"].startswith("PASS:"),"Seven exact-candidate tests must already pass")
    offline=op.master.check_offline(batch/"inputs/r12-offline-evidence.json",SOURCE);op.master.check_candidate_files(offline,manifest)
    op.validate_gate("infrastructure",review/"read-only-infrastructure-evidence.json",manifest)
    previous=read(review/"previous.rules");candidate=read(review/"candidate.rules")
    fragment,helpers=components(impl);new=scoped(previous,candidate,fragment,helpers)
    work=Path(tempfile.mkdtemp(prefix="r12-scoped-",dir=batch))
    print("Private scoped verification folder: "+str(work),flush=True)
    obj(work/"scope-plan.HOLD.json",{"status":"HOLD","originalCandidateRulesSHA256":manifest["candidateRulesSHA256"],"scopedRulesSHA256":sha(new.encode()),"archiveSHA256":manifest["archiveSHA256"],"registry":REGISTRY,"liveActivation":"NOT AUTHORIZED BY THIS SCRIPT","releaseEligible":False})
    helper=load("helper",HERE/"r12-local-release-batch.py")
    results=exercise(impl,package,work,previous,new,helper)
    out=work/"review";out.mkdir()
    for name in ("multi-coach-pages.REVIEW-ONLY.zip","previous.rules"):
        write(out/name,(review/name).read_bytes())
    write(out/"candidate.rules",new.encode())
    updated={**manifest,"candidateRulesSHA256":sha(new.encode()),"rulesScope":"administrator-only tenant registry; synthetic acceptance only","unscopedCandidateRulesSHA256":manifest["candidateRulesSHA256"],"scopeGeneratorSHA256":sha(Path(__file__).read_bytes()),"scopeComparisonTestSHA256":sha((HERE/"test-r12-scoped-compatibility.cjs").read_bytes())}
    obj(out/"release-review-manifest.json",updated)
    op.master.package.verify_review(out);op.master.check_candidate_files(offline,updated)
    obj(out/"scoped-rules-emulator-evidence.json",{"sourceCommit":SOURCE,"archiveSHA256":updated["archiveSHA256"],"candidateRulesSHA256":updated["candidateRulesSHA256"],"previousRulesSHA256":updated["previousRulesSHA256"],"scopeGeneratorSHA256":updated["scopeGeneratorSHA256"],"suites":results,"liveAcceptance":"NOT RUN","releaseEligible":False})
    # Preserve previous read-only evidence separately, not as fresh infrastructure proof.
    write(work/"prior-read-only-infrastructure-evidence.json",(review/"read-only-infrastructure-evidence.json").read_bytes())
    print("SCOPED REVIEW PREPARED - HOLD. Exact archive unchanged. Eight emulator suites passed. No rules activated, no real records changed, no approval or deployment.",flush=True)
    print("Scoped rules SHA256: "+updated["candidateRulesSHA256"],flush=True)
    print("Private review folder: "+str(out),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--fixture",action="store_true");p.add_argument("--batch",type=Path);a=p.parse_args()
    try:
        if a.fixture:fixture()
        elif a.batch:local(a.batch)
        else:p.error("--batch required")
    except Exception as e:
        print("BLOCKED: "+str(e)+". No live changes performed.",file=sys.stderr);sys.exit(1)
