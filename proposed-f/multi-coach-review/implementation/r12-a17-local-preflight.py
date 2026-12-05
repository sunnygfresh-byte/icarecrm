#!/usr/bin/env python3
"""A17 authorized local, read-only preflight and private exact-candidate packaging.
No secret arguments, no rules publication, no deployment. New output folder only.
"""
import argparse, hashlib, importlib.util, json, os, re, subprocess, sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
SOURCE="f8de6bb28a7316511f5a9e8931bced81df55a7e9"
A16="653f5b95dade701030065a11bb9e5f8edbac094b"
RUN16=47487356275
EXPECTED_PREVIOUS="f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd"
def need(ok,msg):
    if not ok:raise ValueError(msg)
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def write(path,data):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w",encoding="utf8") as f:json.dump(data,f,indent=2);f.write("\n")
def check_checkout(root):
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()==SOURCE,"Exact tested A15 checkout required")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=root,text=True).strip(),"Tracked A15 source modified")
def check_live_rules(folder,e):
    need(e.get("scope")=="read-only authorized Firebase rules and billing; no provider writes" and e.get("projectId")=="icare-beta-v4","Wrong live evidence scope")
    need(e.get("billingEnabled") is False and e.get("activeRulesStable") is True and e.get("releaseEligible") is False and e.get("deployment")=="NOT EXECUTED","Live preflight incomplete")
    need(e.get("expectedPreviousRulesSHA256")==EXPECTED_PREVIOUS,"Unexpected prior pin")
    need(sha(folder/"active-live.rules")==e.get("activeRulesSHA256"),"Live rules bytes changed")
    need(sha(folder/"reconstructed-offline.rules")==e.get("reconstructedOfflineRulesSHA256"),"Offline rules bytes changed")
    need(e.get("previousPinMatch")== (e["activeRulesSHA256"]==EXPECTED_PREVIOUS),"Inconsistent pin status")
    return e["previousPinMatch"]
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--tested",type=Path,required=True);p.add_argument("--prior-zip",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
    root=a.tested.resolve();out=a.out.resolve();prior=a.prior_zip.resolve()
    check_checkout(root)
    need(out!=root and root not in out.parents and not out.exists(),"New private output directory outside checkout required")
    proof=load(HERE/"r12-a16-package-proof.py","proof")
    need(sha(prior)==proof.PRIOR,"Pinned prior archive mismatch")
    impl=root/"proposed-f/multi-coach-review/implementation"
    op,local,audit=proof.evidence(impl)
    # Validate the actual A16 run and its retained metadata, not a success string.
    run=proof.gh("actions/runs/"+str(RUN16))
    jobs=proof.gh("actions/runs/"+str(RUN16)+"/jobs")["jobs"]
    need(run.get("head_sha")==A16 and run.get("head_branch")=="v4-r12-a16-release-preparation" and run.get("conclusion")=="success" and run.get("status")=="completed","A16 provenance mismatch")
    need(len(jobs)==3 and all(j.get("conclusion")=="success" for j in jobs),"A16 job evidence incomplete")
    artifacts=proof.gh("actions/runs/"+str(RUN16)+"/artifacts")["artifacts"]
    need(any(x.get("id")==15919195995 and x.get("digest")=="sha256:09609edca61dc95f5ddae287a328601706abb90a07941669554ce679fb928b2e" and x.get("expired") is False for x in artifacts),"A16 exact artifact missing")
    out.mkdir(mode=0o700,parents=True,exist_ok=False)
    offline=out/"a15-offline-evidence.json";offline.write_bytes(local)
    accepted=op.master.check_offline(offline,SOURCE)
    config=out/"firebase-public-config.json";write(config,proof.public_config(prior))
    subprocess.run(["node",str(HERE/"r12-a17-live-rules.mjs"),"READ-ONLY-A17",str(root),str(out)],cwd=root,check=True)
    live=json.loads((out/"a17-live-rules.HOLD.json").read_text())
    result={"scope":"A17 local read-only preflight and exact package preparation","sourceCommit":SOURCE,"a15Run":proof.RUN,"a16Run":RUN16,"activeRulesSHA256":live["activeRulesSHA256"],"previousRulesMatch":check_live_rules(out,live),"actualPackage":"BLOCKED","liveFirebaseSync":"NOT TESTED","liveCloudinary":"NOT TESTED","backupRestore":"NOT TESTED","cloudflare":"NOT TESTED","deployment":"NOT EXECUTED","releaseEligible":False,"status":"HOLD"}
    if not result["previousRulesMatch"]:
        write(out/"a17-result.HOLD.json",result)
        print("HOLD: actual Firebase rules differ from previous reviewed pin. Compare the two private rule files locally before any change.")
        return 2
    review=out/"review"
    subprocess.run([sys.executable,str(impl/"prepare-r12-review-package.py"),"--prior-zip",str(prior),"--public-config",str(config),"--active-rules",str(out/"active-live.rules"),"--out",str(review)],cwd=root,check=True)
    manifest=op.master.package.verify_review(review)
    op.master.check_candidate_files(accepted,manifest)
    need(manifest["candidateRulesSHA256"]==accepted["rulesSHA256"],"Candidate rules differ from tested A15; explicit reconciliation and retest required")
    result.update({"actualPackage":"PASS; PRIVATE REVIEW ONLY","archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"]})
    # Infrastructure check is read-only. Only invoke if local environment already has credentials.
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID") and os.environ.get("CLOUDFLARE_API_TOKEN"):
        r=subprocess.run(["node",str(impl/"r12-infrastructure-preflight.mjs"),"CHECK-R12-READONLY-RELEASE",str(review)],cwd=root)
        result["cloudflare"]="PASS read-only policy and rollback target existence" if r.returncode==0 else "BLOCKED"
    else:result["cloudflare"]="BLOCKED: authorized local Cloudflare credentials unavailable"
    write(out/"a17-result.HOLD.json",result)
    print("Private package prepared. HOLD: live sync/media, rules activation authorization, backup restore and hosted beta acceptance remain pending.")
    return 0
if __name__=="__main__":
    try:sys.exit(main())
    except (ValueError,OSError,subprocess.SubprocessError,KeyError) as e:
        print("BLOCKED: "+type(e).__name__+". Inspect local redacted stage output. No deployment or rules change.",file=sys.stderr);sys.exit(1)
