#!/usr/bin/env python3
"""R12 consolidated local preparation; no live mutations, approvals or deployment.

Run in the already authorized private Windows operator environment. This creates
a new isolated checkout of the exact green engineering commit, not this helper
branch. Only public GitHub material is downloaded; actual rules/config and the
review-only candidate remain local. Never upload the private working directory.
"""
import argparse
import difflib
import hashlib
import importlib.util
import io
import json
import os
import re
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

REPO = "sunnygfresh-byte/icarecrm"
SOURCE = "41982ac855a4744eee1239e3541dc732c5c20c2a"
ENGINEERING_RUN = 47387782899
SUPPLEMENTAL_RUN = 47387821962
SUPPLEMENTAL_SOURCE = "70aa983ac49be0263c7fd85b927c0c2c1f724d1a"
READINESS_RUN = 47390926421
READINESS_SOURCE = "9dd7ddbd6ae9678bd4d46e1ce0e63ea529afc681"
ENGINEERING_DIGEST = "ad06ab6a166097683d703cea83eb29a61ea1537dd8c6acc3de70d0fe5d206435"
READINESS_DIGEST = "84ec781e69cb4c53064cb0c7b42c74ecb1084f75219f053a0f91466ae7370816"
PRIOR = "2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707"
ACTIVE = "f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd"
OFFLINE_BASE = "5a1532d439e3bc1fd1fe2f8bf1dbd244404ce924a6747f304372636d05def99a"
IMPL = Path("proposed-f/multi-coach-review/implementation")
RULE_SUITES = [
    ("test-r12-consent-rules.cjs", "demo-icare-r12-media"),
    ("test-r12-record-rules.cjs", "demo-icare-r12-records"),
    ("test-r12-contact-rules.cjs", "demo-icare-r12-contact"),
    ("test-r12-admin-rules.cjs", "demo-icare-r12-admin"),
    ("test-r12-profile-rules.cjs", "demo-icare-r12-profile"),
    ("test-r12-media-admin-rules.cjs", "demo-icare-r12-media-admin"),
    ("test-r12-permission-matrix.cjs", "demo-icare-r12-permission-matrix"),
]

def need(condition, message):
    if not condition:
        raise RuntimeError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def write_new(path, data):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)

def json_bytes(value):
    return (json.dumps(value, indent=2, sort_keys=True) + "\n").encode()

def validate_config(cfg, client):
    need(isinstance(cfg, dict) and set(cfg) == {"apiKey","appId","authDomain","projectId"},
         "Expected four-field public Firebase config")
    need(cfg["projectId"] == "icare-beta-v4" and cfg["authDomain"] == "icare-beta-v4.firebaseapp.com",
         "Wrong Firebase beta target")
    need(isinstance(cfg["apiKey"], str) and re.fullmatch(r"AIza[A-Za-z0-9_-]{20,60}", cfg["apiKey"]),
         "Invalid Firebase public API key format")
    need(isinstance(cfg["appId"], str) and re.fullmatch(r"1:\d+:web:[a-f0-9]+", cfg["appId"]),
         "Invalid Firebase public app ID format")
    need(all(v in client for v in cfg.values()), "Config does not match pinned archive")
    return cfg

def extract_config(client):
    keys = set(re.findall(r"(?<![A-Za-z0-9_-])AIza[A-Za-z0-9_-]{20,60}(?![A-Za-z0-9_-])", client))
    apps = set(re.findall(r"(?<![A-Za-z0-9_:])1:\d+:web:[a-f0-9]+(?![A-Za-z0-9_])", client))
    need(len(keys)==1 and len(apps)==1,
         "Public config not unique in pinned archive; use --public-config with the existing four-field local file")
    return validate_config({"apiKey":next(iter(keys)), "appId":next(iter(apps)),
                            "authDomain":"icare-beta-v4.firebaseapp.com", "projectId":"icare-beta-v4"}, client)

def validate_run(run, jobs, sha, branch, workflow, names):
    need(run.get("head_repository",{}).get("full_name")==REPO and run.get("head_sha")==sha
         and run.get("head_branch")==branch and run.get("path","").split("@")[0]==workflow
         and run.get("event")=="push" and run.get("status")=="completed" and run.get("conclusion")=="success",
         "GitHub run provenance or conclusion mismatch")
    need(len(jobs)==len(names) and {j.get("name") for j in jobs}==set(names)
         and all(j.get("status")=="completed" and j.get("conclusion")=="success" for j in jobs),
         "GitHub job inventory or result mismatch")

def verify_zip(raw, expected_digest, names):
    need(len(raw)<=10_000_000 and digest(raw)==expected_digest, "Retained evidence artifact digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        need(sorted(z.namelist())==sorted(names), "Unexpected evidence artifact inventory")
        need(all(not i.is_dir() and 0<i.file_size<=10_000_000 for i in z.infolist()), "Invalid artifact entry")
        return {n:z.read(n) for n in names}

def emulator_command(test, package, rules):
    args = ["node", str(test), str(package), str(rules)]
    if os.name=="nt":
        need(all(not any(c in x for c in '%!&|<>^"\r\n') for x in args), "Unsafe local path for Windows emulator command")
        return subprocess.list2cmdline(args)
    return shlex.join(args)

def clean_env():
    env = dict(os.environ)
    for k in list(env):
        if k.upper().startswith(("CLOUDFLARE_", "CLOUDINARY_", "FIREBASE_", "GOOGLE_", "GCLOUD_", "CLOUDSDK_", "GH_", "GITHUB_", "NPM_CONFIG_")) or k.upper() in ("NPM_TOKEN","NODE_AUTH_TOKEN","FIRESTORE_EMULATOR_HOST","NODE_OPTIONS"):
            env.pop(k,None)
    env.update({"CI":"true", "FIREBASE_CLI_DISABLE_USAGE_REPORTING":"true"})
    return env

def isolated_npm_config(inputs, env):
    # npm rejects a file loaded under both userconfig and globalconfig.
    # Use distinct private files without touching machine/user configuration.
    user=inputs/"empty-user.npmrc"; global_config=inputs/"empty-global.npmrc"
    write_new(user,b""); write_new(global_config,b"")
    env["NPM_CONFIG_USERCONFIG"]=str(user)
    env["NPM_CONFIG_GLOBALCONFIG"]=str(global_config)
    env["NPM_CONFIG_REGISTRY"]="https://registry.npmjs.org/"
    return env

def available_loopback_port():
    # Bind only the loopback address; release before the emulator starts.
    # A competing process may still claim the port; startup errors remain fatal.
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
        if os.name=="nt":
            sock.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    need(1024<=port<=65535,"Invalid local emulator port")
    return port

def port_only_test(source, name, port):
    need(name in {test for test,_ in RULE_SUITES},"Unknown rules test")
    need(isinstance(port,int) and 1024<=port<=65535,"Invalid test port")
    need(source.count(b"port:18412")==1,"Unexpected emulator port anchor")
    expected=1 if name=="test-r12-permission-matrix.cjs" else 0
    need(source.count(b"127.0.0.1:18412")==expected,"Unexpected environment assertion anchor")
    result=source.replace(b"port:18412",("port:"+str(port)).encode()).replace(b"127.0.0.1:18412",("127.0.0.1:"+str(port)).encode())
    need(result.replace(("port:"+str(port)).encode(),b"port:18412").replace(("127.0.0.1:"+str(port)).encode(),b"127.0.0.1:18412")==source,"Port adaptation changed unrelated test content")
    return result

def self_test():
    port=available_loopback_port()
    need(1024<=port<=65535,"Loopback port selection failed")
    fixture=b"assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:18412');\n{host:'127.0.0.1',port:18412}"
    adapted=port_only_test(fixture,"test-r12-permission-matrix.cjs",19001)
    need(adapted==fixture.replace(b"18412",b"19001"),"Port-only adaptation failed")
    need(port_only_test(b"{port:18412}","test-r12-consent-rules.cjs",19002)==b"{port:19002}","Consent port adaptation failed")

    with tempfile.TemporaryDirectory() as tmp:
        config=isolated_npm_config(Path(tmp),{})
        user=Path(config["NPM_CONFIG_USERCONFIG"]); glob=Path(config["NPM_CONFIG_GLOBALCONFIG"])
        need(user!=glob and user.read_bytes()==glob.read_bytes()==b"", "Distinct isolated npm config files required")

    cfg={"apiKey":"AIza"+"A"*30, "appId":"1:1234:web:abc123", "authDomain":"icare-beta-v4.firebaseapp.com", "projectId":"icare-beta-v4"}
    client=json.dumps(cfg)
    need(extract_config(client)==cfg, "Fixture extraction failed")
    for invalid in (client+" "+("AIza"+"B"*30), client.replace("icare-beta-v4","other-beta")):
        try: extract_config(invalid)
        except RuntimeError: pass
        else: raise RuntimeError("Ambiguous or foreign config accepted")
    b=io.BytesIO()
    with zipfile.ZipFile(b,"w") as z:
        z.writestr("fixture.json",b"{}")
    raw=b.getvalue()
    need(verify_zip(raw,digest(raw),["fixture.json"])=={"fixture.json":b"{}"}, "Fixture digest check failed")
    try: verify_zip(raw,"0"*64,["fixture.json"])
    except RuntimeError: pass
    else: raise RuntimeError("Tampered artifact accepted")
    valid={"head_repository":{"full_name":REPO},"head_sha":SOURCE,"head_branch":"test","path":"test.yml","event":"push","status":"completed","conclusion":"success"}
    jobs=[{"name":"fixture","status":"completed","conclusion":"success"}]
    validate_run(valid,jobs,SOURCE,"test","test.yml",["fixture"])
    try: validate_run({**valid,"conclusion":"failure"},jobs,SOURCE,"test","test.yml",["fixture"])
    except RuntimeError: pass
    else: raise RuntimeError("Failed CI run accepted")
    need(len(RULE_SUITES)==7 and all(p.startswith("demo-") for _,p in RULE_SUITES), "Unsafe emulator project")
    print("PASS: local orchestration guard self-tests; no provider access or writes")

def main(args):
    root=args.work_root.resolve()
    need(root.is_dir() and root.name=="private-beta-operator", "Use the existing private-beta-operator folder")
    for tool in ("git","gh","node","npm"):
        need(shutil.which(tool) or (os.name=="nt" and shutil.which(tool+".cmd")), tool+" is not installed or not on PATH")
    folder=Path(tempfile.mkdtemp(prefix="r12-41982ac-",dir=root))
    inputs=folder/"inputs"; inputs.mkdir(mode=0o700)
    logs=folder/"logs"; logs.mkdir(mode=0o700)
    repo=folder/"source"; review=folder/"review"; scratch=folder/"mock-tests"
    scratch.mkdir(mode=0o700)
    report={"status":"HOLD","releaseEligible":False,"sourceCommit":SOURCE,"engineeringRun":ENGINEERING_RUN,
            "supplementalRun":SUPPLEMENTAL_RUN,"readinessRun":READINESS_RUN,"checks":{},
            "liveWrites":"NOT RUN","liveRollback":"NOT RUN","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED"}
    report_path=folder/"local-release-status.HOLD.json"
    def save():
        tmp=folder/"local-release-status.tmp"
        tmp.write_bytes(json_bytes(report))
        os.replace(tmp,report_path)
    def passed(key, status="PASS"):
        report["checks"][key]=status;save();print(key+": "+status,flush=True)
    def cmd(argv,cwd=None,env=None,label=None,allow_failure=False,timeout=1800):
        argv=[str(x) for x in argv]
        exe=shutil.which(argv[0]+".cmd") if os.name=="nt" and argv[0]=="npm" else None
        argv[0]=exe or shutil.which(argv[0]) or argv[0]
        result=subprocess.run(argv,cwd=cwd,env=env,capture_output=True,timeout=timeout)
        if label:
            write_new(logs/(label+".log"),result.stdout+b"\n--- STDERR ---\n"+result.stderr)
        need(allow_failure or result.returncode==0, (label or argv[0])+" failed (exit "+str(result.returncode)+")")
        return result
    def gh(path):
        return json.loads(cmd(["gh","api","repos/"+REPO+"/"+path],timeout=90).stdout)
    def run_and_jobs(run):
        return gh("actions/runs/"+str(run)),gh("actions/runs/"+str(run)+"/jobs?per_page=100")["jobs"]
    def artifact(run,name,expected,names):
        rows=[a for a in gh("actions/runs/"+str(run)+"/artifacts?per_page=100")["artifacts"] if a["name"]==name and not a["expired"]]
        need(len(rows)==1,"Expected unique retained artifact: "+name)
        a=rows[0]
        need(a["digest"]=="sha256:"+expected and 0<a["size_in_bytes"]<=10_000_000,"Artifact metadata mismatch: "+name)
        raw=cmd(["gh","api","repos/"+REPO+"/actions/artifacts/"+str(a["id"])+"/zip"],timeout=120).stdout
        return a,raw,verify_zip(raw,expected,names)
    save()
    print("Private batch folder: "+str(folder),flush=True)
    step="GitHub provenance"
    try:
        print("1/8 Verify the three pinned successful workflows and retained evidence",flush=True)
        r,j=run_and_jobs(ENGINEERING_RUN)
        validate_run(r,j,SOURCE,"v4-r12-combined-engineering-review",".github/workflows/r12-combined-engineering-review.yml",["combined","Existing CRM and authorization boundary regression"])
        r,j=run_and_jobs(SUPPLEMENTAL_RUN)
        validate_run(r,j,SUPPLEMENTAL_SOURCE,"v4-r12-supplemental-offline-review",".github/workflows/r12-supplemental-offline-review.yml",["source-boundary","responsive-stress","private-media-contract"])
        r,j=run_and_jobs(READINESS_RUN)
        validate_run(r,j,READINESS_SOURCE,"v4-r12-release-readiness-review",".github/workflows/r12-release-readiness-review.yml",["prior-archive-and-rules","package-and-operator-guards","source-and-promotion-boundaries","evidence-provenance","handoff"])
        meta,raw,data=artifact(ENGINEERING_RUN,"r12-offline-evidence-"+SOURCE,ENGINEERING_DIGEST,["r12-offline-evidence.json","r12-dependency-audit.json"])
        _,_,rd=artifact(READINESS_RUN,"r12-release-readiness-HOLD",READINESS_DIGEST,["r12-release-readiness.HOLD.json"])
        handoff=json.loads(rd["r12-release-readiness.HOLD.json"])
        need(handoff["status"]=="HOLD" and handoff["releaseEligible"] is False
             and handoff["sourceCommit"]==SOURCE and handoff["engineeringRun"]==ENGINEERING_RUN and handoff["supplementalRun"]==SUPPLEMENTAL_RUN
             and handoff["offlineEvidenceSHA256"]==ENGINEERING_DIGEST and handoff["priorArchiveSHA256"]==PRIOR
             and handoff["previousRulesSHA256"]==ACTIVE and handoff["offlineBaseRulesSHA256"]==OFFLINE_BASE
             and len(handoff["checks"])==4 and all(v=="success" for v in handoff["checks"].values()),"Release-readiness record mismatch")
        for name,body in {**data,**rd}.items():write_new(inputs/name,body)
        passed("GitHub provenance")

        step="exact source checkout"
        print("2/8 Checkout exact green engineering source into a new folder",flush=True)
        cmd(["git","-c","core.longpaths=true","clone","--no-checkout","--single-branch","--branch","v4-r12-combined-engineering-review","https://github.com/"+REPO+".git",repo],label="clone")
        cmd(["git","config","core.autocrlf","false"],cwd=repo)
        cmd(["git","config","core.longpaths","true"],cwd=repo)
        cmd(["git","checkout","--detach",SOURCE],cwd=repo,label="checkout")
        need(cmd(["git","rev-parse","HEAD"],cwd=repo).stdout.decode().strip()==SOURCE,"Wrong engineering checkout")
        impl=repo/IMPL
        spec=importlib.util.spec_from_file_location("r12_operational",impl/"r12-operational-acceptance.py")
        op=importlib.util.module_from_spec(spec);spec.loader.exec_module(op)
        op.verify_artifact_bytes(meta,raw,SOURCE,data["r12-offline-evidence.json"])
        offline=op.master.check_offline(inputs/"r12-offline-evidence.json",SOURCE)
        need(handoff["offlineCandidateRulesSHA256"]==offline["rulesSHA256"],"Offline rules evidence mismatch")
        passed("exact source checkout")

        step="prior archive and public config"
        print("3/8 Retrieve and verify the pinned prior archive and beta public config",flush=True)
        cmd(["gh","release","download","icare-beta-v4-multi-native-review","--repo",REPO,"--pattern","multi-coach-pages.zip","--dir",inputs],label="prior-release",timeout=180)
        prior=inputs/"multi-coach-pages.zip"
        need(digest(prior.read_bytes())==PRIOR,"Pinned prior archive mismatch")
        with zipfile.ZipFile(prior) as z:
            need(sorted(z.namelist())==op.master.package.NAMES and z.testzip() is None,"Prior archive inventory or CRC mismatch")
            need(all(0<i.file_size<20_000_000 and not i.is_dir() for i in z.infolist()),"Invalid prior archive entry")
            client=z.read("client.js").decode("utf8")
        cfg=validate_config(json.loads(args.public_config.read_text(encoding="utf-8-sig")),client) if args.public_config else extract_config(client)
        config=inputs/"public-config.json";write_new(config,json_bytes(cfg))
        passed("prior archive and public config")

        step="local build dependencies and audit"
        print("4/8 Install isolated dependencies and record local dependency audit",flush=True)
        env=isolated_npm_config(inputs,clean_env())
        package=repo/"proposed-f"
        install="ci" if (package/"package-lock.json").is_file() else "install"
        cmd(["npm",install,"--ignore-scripts","--no-audit","--no-fund"],cwd=package,env=env,label="npm-install")
        need(not cmd(["git","status","--porcelain","--untracked-files=no"],cwd=repo).stdout.strip(),"Dependency setup changed tracked engineering files")
        audit=cmd(["npm","audit","--omit=dev","--json"],cwd=package,env=env,label="npm-audit",allow_failure=True)
        try:
            a=json.loads(audit.stdout); counts=a.get("metadata",{}).get("vulnerabilities",{})
            need(isinstance(counts.get("total"),int) and not a.get("error"),"Audit unavailable")
            report["localAuditCounts"]=counts
            status="NO_REPORTED_FINDINGS" if counts["total"]==0 else "FINDINGS_REQUIRE_REVIEW"
        except (ValueError,RuntimeError):status="UNAVAILABLE"
        passed("local build dependencies and audit",status)

        step="actual recovery snapshot and exact review archive"
        print("5/8 Read authorized active Firebase rules and build the review-only archive",flush=True)
        operator_env=dict(os.environ);operator_env["ICARE_PYTHON"]=sys.executable
        need(not operator_env.get("FIRESTORE_EMULATOR_HOST") and not operator_env.get("FIREBASE_AUTH_EMULATOR_HOST"),"Live read-only preflight cannot use emulator environment")
        cmd(["node",impl/"prepare-r12-operator.mjs","PREPARE-R12-REVIEW",prior,config,review],cwd=repo,env=operator_env,label="read-only-preparation")
        manifest=op.master.package.verify_review(review)
        need(manifest["sourceCommit"]==SOURCE and manifest["previousRulesSHA256"]==ACTIVE,"Exact package source or recovery pin mismatch")
        op.master.check_candidate_files(offline,manifest)
        report.update({k:manifest[k] for k in ("archiveSHA256","candidateRulesSHA256","previousRulesSHA256","designSHA256")})
        report["offlineCandidateRulesSHA256"]=offline["rulesSHA256"]
        previous=(review/"previous.rules").read_text(encoding="utf8").splitlines(keepends=True)
        candidate=(review/"candidate.rules").read_text(encoding="utf8").splitlines(keepends=True)
        write_new(review/"rules-diff.REVIEW-ONLY.txt","".join(difflib.unified_diff(previous,candidate,fromfile="previous.rules",tofile="candidate.rules")).encode())
        passed("actual recovery snapshot and exact review archive")

        step="exact candidate Worker contract"
        print("6/8 Run PNG and PDF mock-provider tests on the exact packaged Worker",flush=True)
        with zipfile.ZipFile(review/"multi-coach-pages.REVIEW-ONLY.zip") as z:
            worker=z.read("_worker.js")
        key=cfg["apiKey"].encode()
        need(key in worker,"Expected beta runtime key missing from packaged Worker")
        report["workerMatchesOfflineAfterConfigSubstitution"]=digest(worker.replace(key,b"synthetic-offline-only"))==offline["individualFileSHA256"]["_worker.js"]
        worker_file=scratch/"_worker.mjs";write_new(worker_file,worker)
        cmd(["node","--check",worker_file],cwd=repo,env=env,label="worker-syntax")
        test=impl/"test-r12-media-access.mjs"
        cmd(["node",test,worker_file],cwd=repo,env=env,label="worker-png-mock")
        pdf=test.read_text(encoding="utf8").replace("client-photo","client-document").replace("uploadPhotos","uploadDocuments").replace("viewPhotos","viewResources").replace("image/png","application/pdf").replace("resource_type:'image'","resource_type:'raw'")
        old="Uint8Array.from([137,80,78,71,13,10,26,10,1])"
        old_id="'icare-beta-v4-multi/tenant-a/client-1/client-document/'+hash"
        need(pdf.count(old)==1 and pdf.count(old_id)==1,"PDF test transformation anchor mismatch")
        pdf=pdf.replace(old,'new TextEncoder().encode("%PDF-1.4\\nsynthetic")').replace(old_id,old_id+"+'.pdf'")
        pdf_file=scratch/"pdf-test.mjs";write_new(pdf_file,pdf.encode())
        cmd(["node",pdf_file,worker_file],cwd=repo,env=env,label="worker-pdf-mock")
        passed("exact candidate Worker contract")

        step="exact candidate rules compatibility"
        print("7/8 Verify exact candidate rules against tested offline rules",flush=True)
        if manifest["candidateRulesSHA256"]==offline["rulesSHA256"]:
            passed("exact candidate rules compatibility","PASS: exact hash matches green emulator evidence")
        else:
            report["checks"]["exact candidate rules compatibility"]="DIFFERENT HASH: local emulator verification required";save()
            need(shutil.which("java") is not None,"Java is required for exact candidate emulator tests")
            cmd(["java","-version"],env=env,label="java-version")
            cli=package/"node_modules/firebase-tools/lib/bin/firebase.js"
            need(cli.is_file(),"Firebase emulator CLI not installed")
            # The only emulator configuration is a private, loopback, demo-project file.
            emulator=scratch/"rules-emulator";emulator.mkdir(mode=0o700)
            rule_file=emulator/"candidate.rules"
            write_new(rule_file,(review/"candidate.rules").read_bytes())
            need(digest(rule_file.read_bytes())==manifest["candidateRulesSHA256"],"Emulator rules copy mismatch")
            emulator_cfg=emulator/"firebase.json"
            write_new(emulator_cfg,json_bytes({"firestore":{"rules":"candidate.rules"},"emulators":{"firestore":{"host":"127.0.0.1","port":18412},"ui":{"enabled":False},"singleProjectMode":True}}))
            for test_name,project in RULE_SUITES:
                need(project.startswith("demo-"),"Non-demo emulator target refused")
                command=emulator_command(impl/test_name,package/"package.json",rule_file)
                cmd(["node",cli,"emulators:exec","--project",project,"--config",emulator_cfg,"--only","firestore",command],cwd=emulator,env=env,label=test_name,timeout=600)
            passed("exact candidate rules compatibility","PASS: seven local demo-project emulator suites; hash differs from prior offline baseline")

        step="read-only infrastructure and handoff"
        print("8/8 Read-only infrastructure checks when existing local credentials are available",flush=True)
        if os.environ.get("CLOUDFLARE_ACCOUNT_ID") and os.environ.get("CLOUDFLARE_API_TOKEN"):
            cmd(["node",impl/"r12-infrastructure-preflight.mjs","CHECK-R12-READONLY-RELEASE",review],cwd=repo,label="infrastructure")
            op.validate_gate("infrastructure",review/"read-only-infrastructure-evidence.json",manifest)
            passed("read-only infrastructure","PASS: rollback target existence only")
        else:
            passed("read-only infrastructure","PENDING: authorized local Cloudflare credentials not in environment")
        report["preparation"]="COMPLETE; HOLD for independent rules diff, live acceptance, recovery and owner approval"
        save()
        print("PREPARATION COMPLETE - HOLD. No rules activated, live records written, release published or deployment requested.",flush=True)
        print("Status: "+str(report_path),flush=True)
        print("Archive SHA256: "+manifest["archiveSHA256"],flush=True)
        print("Candidate rules SHA256: "+manifest["candidateRulesSHA256"],flush=True)
        return 0
    except Exception as exc:
        report["blockedAt"]=step;report["preparation"]="BLOCKED";save()
        print("BLOCKED at "+step+" ("+type(exc).__name__+"). No live mutation or deployment was requested.",file=sys.stderr,flush=True)
        print("Review local status and logs: "+str(folder),file=sys.stderr,flush=True)
        return 1

def resume(folder):
    folder=folder.resolve()
    need(folder.parent.name=="private-beta-operator" and folder.name.startswith("r12-41982ac-"),"Expected existing private batch folder")
    report_path=folder/"local-release-status.HOLD.json"
    report=json.loads(report_path.read_text(encoding="utf8"))
    need(report["status"]=="HOLD" and report["releaseEligible"] is False and report["sourceCommit"]==SOURCE and report["engineeringRun"]==ENGINEERING_RUN and report["supplementalRun"]==SUPPLEMENTAL_RUN and report["readinessRun"]==READINESS_RUN,"Unexpected batch status or source")
    need(report["liveWrites"]=="NOT RUN" and report["deployment"]=="NOT EXECUTED" and report["ownerApproval"]=="NOT REQUESTED","Unexpected live activity")
    for key in ("GitHub provenance","exact source checkout","prior archive and public config","actual recovery snapshot and exact review archive","exact candidate Worker contract"):
        need(report["checks"].get(key)=="PASS","Prior stage not passed: "+key)
    need(report["checks"].get("local build dependencies and audit")=="NO_REPORTED_FINDINGS","Dependency audit requires review")
    repo=folder/"source"; review=folder/"review"; inputs=folder/"inputs"; package=repo/"proposed-f"; impl=repo/IMPL
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=repo,text=True).strip()==SOURCE,"Source changed")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=repo).strip(),"Tracked source changed")
    spec=importlib.util.spec_from_file_location("r12_operational",impl/"r12-operational-acceptance.py")
    op=importlib.util.module_from_spec(spec);spec.loader.exec_module(op)
    manifest=op.master.package.verify_review(review)
    need(manifest["sourceCommit"]==SOURCE and manifest["previousRulesSHA256"]==ACTIVE,"Manifest source or recovery mismatch")
    for key in ("archiveSHA256","candidateRulesSHA256","previousRulesSHA256","designSHA256"):
        need(manifest[key]==report[key],"Previously verified package changed: "+key)
    offline=op.master.check_offline(inputs/"r12-offline-evidence.json",SOURCE)
    op.master.check_candidate_files(offline,manifest)
    need(offline["rulesSHA256"]==report["offlineCandidateRulesSHA256"],"Offline rules hash changed")
    work=Path(tempfile.mkdtemp(prefix="resume-",dir=folder/"mock-tests"))
    env=isolated_npm_config(work,clean_env())
    # No live Firebase credentials or actual project configuration passed to emulator.
    env.pop("GOOGLE_APPLICATION_CREDENTIALS",None)
    def save():
        tmp=folder/"local-release-status.resume.tmp"
        tmp.write_bytes(json_bytes(report));os.replace(tmp,report_path)
    def run(argv,label,environment=env,cwd=work,timeout=600):
        result=subprocess.run([str(x) for x in argv],cwd=cwd,env=environment,capture_output=True,timeout=timeout)
        write_new(work/(label+".log"),result.stdout+b"\n--- STDERR ---\n"+result.stderr)
        need(result.returncode==0,label+" failed (exit "+str(result.returncode)+")")
    step="exact candidate rules compatibility"
    try:
        print("7/8 Resume exact candidate rules verification; package retained",flush=True)
        need(shutil.which("java") is not None,"Java is not on PATH")
        run(["java","-version"],"java-version",timeout=30)
        cli=package/"node_modules/firebase-tools/lib/bin/firebase.js"
        need(cli.is_file(),"Local Firebase CLI missing")
        rules=work/"candidate.rules";write_new(rules,(review/"candidate.rules").read_bytes())
        need(digest(rules.read_bytes())==manifest["candidateRulesSHA256"],"Rules copy mismatch")
        port_records=[]
        for i,(test,project) in enumerate(RULE_SUITES,1):
            need(project.startswith("demo-"),"Non-demo target refused")
            port=available_loopback_port()
            suite=work/("suite-"+str(i));suite.mkdir(mode=0o700)
            cfg=suite/"firebase.json"
            local_rules=suite/"candidate.rules"
            write_new(local_rules,rules.read_bytes())
            need(digest(local_rules.read_bytes())==manifest["candidateRulesSHA256"],"Rules copy mismatch")
            original=(impl/test).read_bytes()
            adapted=port_only_test(original,test,port)
            copy=suite/test;write_new(copy,adapted)
            write_new(cfg,json_bytes({"firestore":{"rules":"candidate.rules"},"emulators":{"firestore":{"host":"127.0.0.1","port":port},"ui":{"enabled":False},"singleProjectMode":True}}))
            record={"test":test,"project":project,"port":port,"originalSHA256":digest(original),"portOnlyCopySHA256":digest(adapted),"rulesSHA256":manifest["candidateRulesSHA256"]}
            write_new(suite/"port-adaptation.json",json_bytes(record))
            print("  "+str(i)+"/"+str(len(RULE_SUITES))+" "+test+" (loopback port "+str(port)+")",flush=True)
            run(["node",cli,"emulators:exec","--project",project,"--config",cfg,"--only","firestore",emulator_command(copy,package/"package.json",local_rules)],test,cwd=suite)
            port_records.append(record)
            print("  PASS",flush=True)
        write_new(work/"port-adaptation-evidence.json",json_bytes(port_records))
        report["checks"][step]="PASS: seven local demo-project emulator suites; exact candidate rules"
        save()
        step="read-only infrastructure"
        print("8/8 Read-only infrastructure checks",flush=True)
        if os.environ.get("CLOUDFLARE_ACCOUNT_ID") and os.environ.get("CLOUDFLARE_API_TOKEN"):
            evidence=review/"read-only-infrastructure-evidence.json"
            if not evidence.exists():
                run(["node",impl/"r12-infrastructure-preflight.mjs","CHECK-R12-READONLY-RELEASE",review],"infrastructure",dict(os.environ),repo,120)
            op.validate_gate("infrastructure",evidence,manifest)
            report["checks"][step]="PASS: rollback target existence only"
        else:
            report["checks"][step]="PENDING: authorized local Cloudflare credentials not in environment"
        report.pop("blockedAt",None)
        report["preparation"]="COMPLETE; HOLD for independent rules diff, live acceptance, recovery and owner approval"
        save()
        print("PREPARATION COMPLETE - HOLD. No live mutations or deployment.",flush=True)
        print("Infrastructure: "+report["checks"][step],flush=True)
        return 0
    except Exception as exc:
        report["blockedAt"]=step;report["preparation"]="BLOCKED";save()
        print("BLOCKED at "+step+" ("+type(exc).__name__+"). Local logs: "+str(work),file=sys.stderr,flush=True)
        return 1

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--self-test",action="store_true")
    p.add_argument("--work-root",type=Path)
    p.add_argument("--resume",type=Path)
    p.add_argument("--public-config",type=Path)
    a=p.parse_args()
    if a.self_test:
        self_test()
    elif a.resume:
        try:sys.exit(resume(a.resume))
        except Exception as exc:
            print("BLOCKED before resume: "+type(exc).__name__+": "+str(exc),file=sys.stderr);sys.exit(1)
    elif a.work_root:
        try: sys.exit(main(a))
        except Exception as exc:
            print("BLOCKED before batch creation: "+str(exc),file=sys.stderr)
            sys.exit(1)
    else:
        p.error("--work-root is required")
