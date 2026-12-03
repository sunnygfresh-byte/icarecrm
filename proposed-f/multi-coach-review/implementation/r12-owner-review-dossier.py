"""Generate a private exact-candidate owner review dossier, never approve or deploy.
Manual receipts are assertions by the operator, not independently verified proof.
"""
import argparse,hashlib,importlib.util,json,re,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("operational",HERE/"r12-operational-acceptance.py")
op=importlib.util.module_from_spec(spec);spec.loader.exec_module(op)
master=op.master
REQUIRED=("connected_visual_parity","browser_native_two_way_persistence","dependency_security_review","coordinated_rules_pages_recovery")
def need(value,message):
    if not value:raise ValueError(message)
def validate_receipts(receipts,manifest,folder):
    need(set(receipts)==set(REQUIRED),"All four independent human review receipts required")
    for gate in REQUIRED:
        row=receipts[gate]
        need(set(row)=={"result","sourceCommit","archiveSHA256","candidateRulesSHA256","evidenceFile","evidenceSHA256","reviewer","reviewedAt"},"Wrong receipt fields")
        need(row["result"]=="PASS" and all(row[k]==manifest[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")),"Receipt not bound to candidate")
        need(isinstance(row["reviewer"],str) and 1<=len(row["reviewer"])<=120 and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z",row["reviewedAt"]),"Missing reviewer or timestamp")
        name=row["evidenceFile"]
        need(isinstance(name,str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}",name),"Evidence must be a private local file")
        path=folder/name
        need(path.is_file() and not path.is_symlink() and 0<path.stat().st_size<=50_000_000,"Missing receipt attachment")
        need(hashlib.sha256(path.read_bytes()).hexdigest()==row["evidenceSHA256"],"Receipt attachment digest mismatch")
    need(len({r["evidenceFile"] for r in receipts.values()})==len(REQUIRED),"Independent review files required")
def plan(manifest,ci_run,artifact,automatic,receipts,infrastructure):
    need(set(automatic)==set(op.GATES),"Missing automated gate")
    need(all(re.fullmatch(r"[a-f0-9]{64}",h) for h in automatic.values()),"Missing evidence hash")
    return {"scope":"private owner review plan; no authority to publish or deploy","sourceCommit":manifest["sourceCommit"],"archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"],"previousRulesSHA256":manifest["previousRulesSHA256"],"designSHA256":manifest["designSHA256"],"targetProject":"icare-beta-v4","targetPages":"icare-beta-v4-multi","targetPagesBranch":"synthetic-beta","protectedGitHubBranch":"v4-multi-coach-beta-review","protectedEnvironment":"icare-beta-v4-multi","owner":"sunnygfresh-byte","ciRun":ci_run,"ciArtifact":artifact,"automatedEvidenceSHA256":automatic,"manualReceiptSHA256":hashlib.sha256(json.dumps(receipts,sort_keys=True,separators=(",",":")).encode()).hexdigest(),"manualEvidence":"operator-attested; independently review before approval","previousPagesDeploymentId":infrastructure["rollbackDeploymentId"],"proposedReleaseTag":"icare-beta-v4-r12-"+manifest["sourceCommit"][:12]+"-"+manifest["archiveSHA256"][:12],"releaseAsset":"multi-coach-pages.zip","ownerApproval":"NOT REQUESTED","releasePublication":"NOT EXECUTED","deployment":"NOT EXECUTED","status":"HOLD","releaseEligible":False}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",required=True,type=int);p.add_argument("--offline-evidence",required=True,type=Path);p.add_argument("--review-dir",required=True,type=Path);p.add_argument("--receipts",required=True,type=Path)
    a=p.parse_args();source=master.current_source();folder=a.review_dir.resolve()
    need(master.ROOT not in folder.parents and folder!=master.ROOT,"Private directory required")
    op.verify_ci(op.gh("actions/runs/"+str(a.run)),op.gh("actions/runs/"+str(a.run)+"/jobs")["jobs"],source)
    artifact=op.verify_ci_artifact(a.run,source,a.offline_evidence.read_bytes())
    m=master.package.verify_review(folder);need(m["sourceCommit"]==source,"Source changed")
    master.check_candidate_files(master.check_offline(a.offline_evidence,source),m)
    evidence={}
    for gate in op.GATES:
        path=folder/op.FILES[gate];op.validate_gate(gate,path,m);evidence[gate]=hashlib.sha256(path.read_bytes()).hexdigest()
    receipts=json.loads(a.receipts.read_text());validate_receipts(receipts,m,folder)
    infra=json.loads((folder/op.FILES["infrastructure"]).read_text())
    result=plan(m,a.run,artifact,evidence,receipts,infra)
    op.write_private(folder/"owner-review-plan.HOLD.json",result)
    print("Private owner review dossier generated. HOLD. Owner must independently inspect and authorize exact release. No publication or deployment.")
if __name__=="__main__":
    try:main()
    except Exception as e:print("BLOCKED: "+type(e).__name__+". No approval or deployment performed.",file=sys.stderr);sys.exit(1)
