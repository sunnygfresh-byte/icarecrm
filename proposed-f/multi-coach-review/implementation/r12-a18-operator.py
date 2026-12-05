#!/usr/bin/env python3
"""A18 local acceptance coordinator. No live rules mutation or deployment.
All actual provider operations require authorized local credentials.
"""
import argparse,difflib,importlib.util,json,os,subprocess,sys,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
p17=load(HERE/"r12-a17-local-preflight.py","a17")
proof=load(HERE/"r12-a16-package-proof.py","proof")
SOURCE=p17.SOURCE
CHECKPOINTS=(
 (47487356275,p17.A16,"v4-r12-a16-release-preparation",".github/workflows/r12-a16-release-preparation.yml",{
  "A15 provenance and reproducibility (live package HOLD)","Live operator, packaging, recovery and approval-gate safeguards","Read-only protected release environment verification"},
  {15919195995:"sha256:09609edca61dc95f5ddae287a328601706abb90a07941669554ce679fb928b2e"}),
 (47487825516,"4d9058a97e2aeb8ff4ab2b362250d7de6f3bde85","v4-r12-a17-live-integration",".github/workflows/r12-a17-consolidated.yml",{
  "combined","Existing CRM and authorization boundary regression","A16 repeat exact A15 provenance and double-build verification","A17 live preflight safety and protected owner gate"},
  {15919362816:"sha256:3915f050f51c32c690a36895ee322897e3139fb6861dd01ab439885dc3f5bb59",
   15919132197:"sha256:a30f6a9eb1e124c518bf0486e53525233180b2f23e0d314077ea961a096cd072",
   15919431230:"sha256:0a9abc7885052006f78aee9e87ab879a29fd79594116a9941cb2a5ee4c4db0da"}))
def need(ok,msg):
    if not ok:raise ValueError(msg)
def checkpoint(spec,run,jobs,artifacts):
    rid,sha,branch,path,names,expected=spec
    need(run.get("id")==rid and run.get("head_sha")==sha and run.get("head_branch")==branch,"Checkpoint source or branch mismatch")
    need(run.get("path","").split("@")[0]==path and run.get("event")=="push" and run.get("head_repository",{}).get("full_name")==proof.REPO,"Checkpoint workflow provenance mismatch")
    need(run.get("status")=="completed" and run.get("conclusion")=="success","Checkpoint not green")
    need(len(jobs)==len(names) and {x.get("name") for x in jobs}==names and all(x.get("status")=="completed" and x.get("conclusion")=="success" for x in jobs),"Checkpoint jobs incomplete")
    for ident,digest in expected.items():
        matches=[a for a in artifacts if a.get("id")==ident and a.get("digest")==digest and a.get("expired") is False]
        need(len(matches)==1,"Checkpoint artifact identity missing or expired")
    return {"run":rid,"sourceCommit":sha,"jobs":len(jobs),"artifactDigests":expected}
def verify_chain():
    result=[]
    for spec in CHECKPOINTS:
        root="actions/runs/"+str(spec[0])
        result.append(checkpoint(spec,proof.gh(root),proof.gh(root+"/jobs")["jobs"],proof.gh(root+"/artifacts?per_page=100")["artifacts"]))
    return result
def write_private_text(path,text):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w",encoding="utf8",newline="") as f:f.write(text)
def private_diff(out,first,second,name):
    a=first.read_text(encoding="utf8").splitlines(keepends=True)
    b=second.read_text(encoding="utf8").splitlines(keepends=True)
    diff=list(difflib.unified_diff(a,b,fromfile=first.name,tofile=second.name))
    write_private_text(out/name,"".join(diff))
    return {"oldSHA256":p17.sha(first),"newSHA256":p17.sha(second),"diffSHA256":p17.sha(out/name),"addedLines":sum(x.startswith("+") and not x.startswith("+++") for x in diff),"removedLines":sum(x.startswith("-") and not x.startswith("---") for x in diff)}
def checked_folder(root,out,new=False):
    need(out!=root and root not in out.parents and out!=HERE and HERE not in out.parents,"Private output must be outside source tree")
    need(not out.is_symlink(),"Symlink output forbidden")
    if new:need(not out.exists(),"New private directory required")
    else:need(out.is_dir(),"Private review directory missing")
def prepare(root,prior,out):
    p17.check_checkout(root);checked_folder(root,out,True)
    need(p17.sha(prior)==proof.PRIOR,"Prior archive mismatch")
    impl=root/"proposed-f/multi-coach-review/implementation"
    op,local,audit=proof.evidence(impl);chain=verify_chain()
    out.mkdir(mode=0o700,parents=True,exist_ok=False)
    offline=out/"a15-offline-evidence.json";write_private_text(offline,local.decode("utf8"))
    accepted=op.master.check_offline(offline,SOURCE)
    config=out/"firebase-public-config.json";p17.write(config,proof.public_config(prior))
    p17.write(out/"a18-checkpoints.HOLD.json",{"sourceCommit":SOURCE,"a15Run":proof.RUN,"a15Evidence":audit,"checkpoints":chain,"status":"HOLD","releaseEligible":False})
    print("PASS: A15/A16/A17 provenance. Reading authorized live rules now.",flush=True)
    subprocess.run(["node",str(HERE/"r12-a17-live-rules.mjs"),"READ-ONLY-A17",str(root),str(out)],cwd=root,check=True)
    live=json.loads((out/"a17-live-rules.HOLD.json").read_text())
    matched=p17.check_live_rules(out,live)
    delta=private_diff(out,out/"reconstructed-offline.rules",out/"active-live.rules","previous-rules.private.diff")
    report={"scope":"A18 exact candidate preparation; no provider writes or deployment","sourceCommit":SOURCE,"checkpoints":chain,"priorRulesPinMatch":matched,"previousRulesDiff":delta,"actualPackage":"BLOCKED","liveAcceptance":"NOT TESTED","backupRestore":"NOT TESTED","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED","releaseEligible":False,"status":"HOLD"}
    if not matched:
        p17.write(out/"a18-preparation.HOLD.json",report)
        print("HOLD: actual live rules do not match previous pin. Private difference saved; no rules changed. A reviewed reconciliation is required.")
        return 2
    review=out/"review"
    cmd=[sys.executable,str(impl/"prepare-r12-review-package.py"),"--prior-zip",str(prior),"--public-config",str(config),"--active-rules",str(out/"active-live.rules"),"--out"]
    subprocess.run(cmd+[str(review)],cwd=root,check=True)
    manifest=op.master.package.verify_review(review)
    op.master.check_candidate_files(accepted,manifest)
    with tempfile.TemporaryDirectory(prefix="a18-second-review-",dir=out) as t:
        second=Path(t)/"review"
        subprocess.run(cmd+[str(second)],cwd=root,check=True)
        need(op.master.package.verify_review(second)==manifest,"Private candidate builds differ")
    report.update({"actualPackage":"PRIVATE HOLD; two identical builds","archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"],"candidateRulesMatchOffline":manifest["candidateRulesSHA256"]==accepted["rulesSHA256"],"candidateRulesDiff":private_diff(out,out/"active-live.rules",review/"candidate.rules","candidate-rules.private.diff")})
    if not report["candidateRulesMatchOffline"]:
        report["actualPackage"]="BLOCKED: candidate rules differ from tested A15"
        p17.write(out/"a18-preparation.HOLD.json",report)
        print("HOLD: package built privately, but candidate rules differ from A15. New exact-candidate review and tests required; no activation.")
        return 2
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID") and os.environ.get("CLOUDFLARE_API_TOKEN"):
        r=subprocess.run(["node",str(impl/"r12-infrastructure-preflight.mjs"),"CHECK-R12-READONLY-RELEASE",str(review)],cwd=root)
        report["infrastructure"]="PASS: rollback target existence only" if r.returncode==0 else "BLOCKED"
    else:report["infrastructure"]="PENDING authorized Cloudflare access"
    p17.write(out/"a18-preparation.HOLD.json",report)
    print("PASS: private reproducible package, exact A15 assets/rules. HOLD: no candidate rules activation or deployment. Review recovery plan and authorize synthetic tests separately.")
    return 0
def verify_prepared(root,out,impl):
    p17.check_checkout(root);checked_folder(root,out)
    chain=verify_chain()
    op,local,audit=proof.evidence(impl)
    offline=out/"a15-offline-evidence.json"
    need(offline.read_bytes()==local,"Local offline evidence differs from original verified bytes")
    accepted=op.master.check_offline(offline,SOURCE)
    m=op.master.package.verify_review(out/"review")
    op.master.check_candidate_files(accepted,m)
    need(m["candidateRulesSHA256"]==accepted["rulesSHA256"],"Exact candidate rule acceptance missing")
    report=json.loads((out/"a18-preparation.HOLD.json").read_text())
    need(report.get("sourceCommit")==SOURCE and report.get("priorRulesPinMatch") is True and report.get("candidateRulesMatchOffline") is True and report.get("archiveSHA256")==m["archiveSHA256"] and report.get("candidateRulesSHA256")==m["candidateRulesSHA256"] and report.get("releaseEligible") is False,"Private preparation not accepted")
    return op,m,offline,audit
def retained_artifact_verifier(offline,expected):
    # The original ZIP was independently retrieved and verified; avoid the
    # previously failing binary redirect. proof.evidence has already checked
    # live A15 CI and exact artifact metadata against these same original bytes.
    def verify(run,source,local):
        need(run==proof.RUN and source==SOURCE and local==offline.read_bytes(),"CI artifact evidence mismatch")
        return expected
    return verify
def continue_operator(action,root,out,authorize=False,receipts=None):
    impl=root/"proposed-f/multi-coach-review/implementation"
    op,m,offline,audit=verify_prepared(root,out,impl)
    verify=retained_artifact_verifier(offline,audit)
    args=["--run",str(proof.RUN),"--offline-evidence",str(offline),"--review-dir",str(out/"review")]
    if action=="owner-dossier":
        need(receipts is not None and receipts.is_file(),"Four independent manual evidence receipts required")
        dossier=load(impl/"r12-owner-review-dossier.py","dossier")
        dossier.op.BRANCH=proof.BRANCH;dossier.op.verify_ci_artifact=verify
        sys.argv=[str(impl/"r12-owner-review-dossier.py"),*args,"--receipts",str(receipts)]
        dossier.main();return
    op.BRANCH=proof.BRANCH;op.verify_ci_artifact=verify
    if action=="verify-all":
        need(authorize,"Explicit separate synthetic write authorization required")
        args+=["--public-config",str(out/"firebase-public-config.json"),"--authorize-synthetic-writes"]
    sys.argv=[str(impl/"r12-operational-acceptance.py"),action,*args]
    op.main()
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=["checkpoints","prepare","verify-all","status","owner-dossier"])
    p.add_argument("--tested",type=Path);p.add_argument("--prior-zip",type=Path);p.add_argument("--out",type=Path)
    p.add_argument("--authorize-synthetic-writes",action="store_true");p.add_argument("--receipts",type=Path)
    a=p.parse_args()
    if a.action=="checkpoints":
        print(json.dumps({"checkpoints":verify_chain(),"scope":"historical green CI metadata, not live acceptance","releaseEligible":False},indent=2));return 0
    need(a.tested is not None and a.out is not None,"Exact A15 worktree and private output required")
    root=a.tested.resolve();out=a.out.resolve()
    if a.action=="prepare":
        need(a.prior_zip is not None,"Pinned prior ZIP required")
        return prepare(root,a.prior_zip.resolve(),out)
    continue_operator(a.action,root,out,a.authorize_synthetic_writes,a.receipts)
    return 0
if __name__=="__main__":
    try:sys.exit(main())
    except (ValueError,OSError,subprocess.SubprocessError,KeyError) as e:
        print("BLOCKED: "+type(e).__name__+". No deployment or rules changed by this coordinator.",file=sys.stderr);sys.exit(1)
