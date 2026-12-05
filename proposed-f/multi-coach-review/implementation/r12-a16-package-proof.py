#!/usr/bin/env python3
"""Build the exact accepted A15 source twice, verify hashes, retain redacted HOLD evidence only.
No provider connection or deployment. Pinned baseline rules are NOT live rules evidence.
"""
import argparse, hashlib, importlib.util, io, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
SOURCE="f8de6bb28a7316511f5a9e8931bced81df55a7e9"
RUN=47484735534
REPO="sunnygfresh-byte/icarecrm"
BRANCH="v4-r12-proposal-f-visual-repair-a2"
WORKFLOW=".github/workflows/r12-combined-engineering-review.yml"
PRIOR="2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707"
ACTIVE="f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd"
def need(ok,msg):
    if not ok:raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def gh(endpoint,raw=False):
    b=subprocess.check_output(["gh","api","repos/"+REPO+"/"+endpoint],stderr=subprocess.DEVNULL)
    return b if raw else json.loads(b)
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def evidence(impl):
    op=load(impl/"r12-operational-acceptance.py","operational")
    # A15 is the exact, specifically authorized visual repair branch, not main.
    op.BRANCH=BRANCH
    run=gh("actions/runs/"+str(RUN));jobs=gh("actions/runs/"+str(RUN)+"/jobs")["jobs"]
    op.verify_ci(run,jobs,SOURCE)
    items=gh("actions/runs/"+str(RUN)+"/artifacts?per_page=100")["artifacts"]
    found=[x for x in items if x["name"]=="r12-offline-evidence-"+SOURCE and not x["expired"]]
    need(len(found)==1,"Unique A15 evidence missing")
    a=found[0];need(0<a["size_in_bytes"]<=10_000_000,"Evidence size")
    raw=gh("actions/artifacts/"+str(a["id"])+"/zip",True)
    need(len(raw)<=10_000_000 and a["digest"]=="sha256:"+sha(raw),"Evidence archive digest")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        local=z.read("r12-offline-evidence.json")
    audit=op.verify_artifact_bytes(a,raw,SOURCE,local)
    return op,local,audit
def public_config(prior):
    # Recover only the already-published Firebase web configuration from the
    # checksum-pinned baseline. No service account, passwords or API secrets.
    with zipfile.ZipFile(prior) as z:
        need(z.testzip() is None,"Pinned archive invalid")
        cfg=[]
        for name in ("client.js","coach.js"):
            s=z.read(name).decode("utf8")
            need("icare-beta-v4.firebaseapp.com" in s and "icare-beta-v4" in s,"Wrong project in baseline")
            keys=set(re.findall(r'["\x27](AIza[A-Za-z0-9_-]{20,60})["\x27]',s))
            ids=set(re.findall(r'["\x27](1:\d+:web:[a-f0-9]+)["\x27]',s))
            need(len(keys)==len(ids)==1,"Ambiguous public configuration; operator input required")
            cfg.append(dict(apiKey=next(iter(keys)),appId=next(iter(ids)),authDomain="icare-beta-v4.firebaseapp.com",projectId="icare-beta-v4"))
        need(cfg[0]==cfg[1],"Coach/client Firebase config mismatch")
        return cfg[0]
def main():
    p=argparse.ArgumentParser();p.add_argument("--tested",type=Path,required=True);p.add_argument("--prior-zip",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
    tested=a.tested.resolve();prior=a.prior_zip.resolve();out=a.out.resolve()
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=tested,text=True).strip()==SOURCE,"Wrong source checkout")
    need(sha(prior.read_bytes())==PRIOR,"Pinned prior archive changed")
    impl=tested/"proposed-f/multi-coach-review/implementation"
    op,local,audit=evidence(impl)
    out.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="r12-a16-private-") as t:
        t=Path(t);ep=t/"offline.json";ep.write_bytes(local)
        accepted=op.master.check_offline(ep,SOURCE)
        cfg=t/"public-config.json";cfg.write_text(json.dumps(public_config(prior)),encoding="utf8")
        rules=t/"baseline.rules"
        source_rules=tested/"proposed-f/multi-coach-review/rules.mjs"
        # Reconstruct pinned previous rules locally, never represent as live rules.
        rules.write_bytes(subprocess.check_output(["node","--input-type=module","-e","import {multiCoachRules} from "+json.dumps(source_rules.as_uri())+";process.stdout.write(await multiCoachRules());"],cwd=tested))
        need(sha(rules.read_bytes())==ACTIVE,"Pinned previous rules reconstruction differs")
        manifests=[]
        for label in ("one","two"):
            dest=t/label
            subprocess.run([sys.executable,str(impl/"prepare-r12-review-package.py"),"--prior-zip",str(prior),"--public-config",str(cfg),"--active-rules",str(rules),"--out",str(dest)],cwd=tested,check=True)
            m=op.master.package.verify_review(dest)
            op.master.check_candidate_files(accepted,m)
            need(m["candidateRulesSHA256"]==accepted["rulesSHA256"],"Candidate rules not identical to tested rules")
            manifests.append(m)
        need(manifests[0]==manifests[1],"Two package builds differ")
        m=manifests[0]
        # Only checksums, counts and explicit holds; do not retain the actual
        # Pages archive, configuration, rules source, account IDs or credentials.
        report={"scope":"two exact A15 candidate builds using pinned previous rules; no live rules or provider verification","sourceCommit":SOURCE,"orchestrationCommit":os.environ.get("GITHUB_SHA"),"ciRun":RUN,"ciEvidence":audit,"archiveSHA256":m["archiveSHA256"],"candidateRulesSHA256":m["candidateRulesSHA256"],"previousRulesSHA256":m["previousRulesSHA256"],"designSHA256":m["designSHA256"],"pageSHA256":m["pages"],"deterministicPackage":"PASS","testedStaticFiles":"PASS","testedRules":"PASS","worker":"real public Firebase web configuration; offline Worker differs by expected config; live acceptance pending","backupRestore":"NOT TESTED","liveFirebase":"NOT TESTED","liveCloudinary":"NOT TESTED","deployment":"NOT EXECUTED","approval":"NOT REQUESTED","releaseEligible":False,"status":"HOLD"}
        (out/"a16-package-evidence.HOLD.json").write_text(json.dumps(report,indent=2)+"\n")
    print("PASS: exact accepted source, verified A15 evidence, deterministic package twice, static and rule hashes matched. Private temporary archives removed. HOLD.")
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("BLOCKED: "+type(e).__name__+"; inspect redacted stage output. No deployment or rules change.",file=sys.stderr);sys.exit(1)
