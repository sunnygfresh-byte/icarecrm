"""One local, resumable R12 release acceptance sequence. Never publishes or deploys.
The existing candidate rules must already be explicitly authorized and active
before live tests; this program never activates them.
"""
import argparse,hashlib,importlib.util,io,json,os,re,subprocess,sys,zipfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("master",HERE/"r12-master-operator.py")
master=importlib.util.module_from_spec(spec);spec.loader.exec_module(master)
REPO="sunnygfresh-byte/icarecrm"
BRANCH="v4-r12-combined-engineering-review"
WORKFLOW=".github/workflows/r12-combined-engineering-review.yml"
GATES=("infrastructure","firebase","sync","media","browser")
FILES={"firebase":"live-firebase-read-evidence.json","sync":"live-firebase-sync-evidence.json","media":"live-media-evidence.json","browser":"live-browser-evidence.json","infrastructure":"read-only-infrastructure-evidence.json"}
def need(value,message):
    if not value:raise ValueError(message)
def verify_ci(run,jobs,source):
    need(run.get("head_sha")==source and run.get("head_branch")==BRANCH,"CI source/branch mismatch")
    need(run.get("path","").split("@")[0]==WORKFLOW and run.get("event")=="push","Unexpected workflow")
    need(run.get("status")=="completed" and run.get("conclusion")=="success","CI not green")
    need(run.get("head_repository",{}).get("full_name")==REPO,"Unexpected repository")
    need(len(jobs)==2 and {j.get("name") for j in jobs}=={"combined","Existing CRM and authorization boundary regression"},"Unexpected job inventory")
    need(all(j.get("status")=="completed" and j.get("conclusion")=="success" for j in jobs),"CI job not green")
def verify_infrastructure(e,m):
    need(e.get("scope")=="read-only configuration and rollback target existence; rollback execution not tested","Unexpected infrastructure evidence")
    need(all(e.get(k)==m[k] for k in ("sourceCommit","archiveSHA256","targetPages")),"Infrastructure candidate mismatch")
    need(e.get("ownerPolicy")=="PASS" and e.get("pagesTarget")=="PASS" and e.get("rollbackTarget")=="EXISTS","Infrastructure gates incomplete")
    need(re.fullmatch(r"[a-f0-9-]{16,64}",e.get("rollbackDeploymentId","")) is not None,"Invalid rollback ID")
    need(e.get("rollbackExecution")=="NOT TESTED" and e.get("deployment")=="NOT EXECUTED" and e.get("releaseEligible") is False,"Unexpected live mutation claim")
def validate_gate(gate,path,m):
    need(path.is_file() and not path.is_symlink(),"Missing or invalid evidence")
    e=json.loads(path.read_text(encoding="utf8"))
    {"firebase":master.verify_firebase_evidence,"sync":master.verify_sync_evidence,"media":master.check_live,"browser":master.verify_browser_evidence,"infrastructure":verify_infrastructure}[gate](e,m)
def write_private(path,obj):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w",encoding="utf8") as f:json.dump(obj,f,indent=2);f.write("\n")
def gh(path):
    r=subprocess.run(["gh","api","repos/"+REPO+"/"+path],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,check=True)
    return json.loads(r.stdout)
def verify_artifact_bytes(meta,raw,source,local):
    need(meta.get("name")=="r12-offline-evidence-"+source and meta.get("expired") is False,"Wrong or expired CI artifact")
    need(meta.get("digest")=="sha256:"+hashlib.sha256(raw).hexdigest(),"CI artifact digest mismatch")
    need(len(raw)<=10_000_000,"CI evidence archive too large")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        need(sorted(z.namelist())==["r12-dependency-audit.json","r12-offline-evidence.json"],"Unexpected CI evidence archive")
        for i in z.infolist():need(0<i.file_size<=10_000_000 and not i.is_dir(),"Invalid CI evidence entry")
        need(z.read("r12-offline-evidence.json")==local,"Local evidence is not the GitHub artifact")
        audit=json.loads(z.read("r12-dependency-audit.json"))
        counts=audit.get("metadata",{}).get("vulnerabilities",{})
        return {"artifactDigest":meta["digest"],"auditAvailable":isinstance(counts,dict) and isinstance(counts.get("total"),int) and not audit.get("error"),"vulnerabilities":counts if isinstance(counts,dict) else {}}
def verify_ci_artifact(run,source,local):
    items=gh("actions/runs/"+str(run)+"/artifacts?per_page=100")["artifacts"]
    matches=[x for x in items if x.get("name")=="r12-offline-evidence-"+source and not x.get("expired")]
    need(len(matches)==1,"Unique retained CI evidence required")
    artifact=matches[0]
    need(isinstance(artifact.get("id"),int) and artifact["id"]>0,"Invalid artifact ID")
    need(0<artifact.get("size_in_bytes",0)<=10_000_000,"Invalid artifact size")
    result=subprocess.run(["gh","api","repos/"+REPO+"/actions/artifacts/"+str(artifact["id"])+"/zip"],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
    return verify_artifact_bytes(artifact,result.stdout,source,local)
def validate_input(data):
    need(isinstance(data,dict) and set(data)=={"tokens","browser"},"Expected local token and browser inputs")
    t=data["tokens"];b=data["browser"]
    need(isinstance(t,dict) and set(t)=={"coachA","coachB","clientA","clientB"},"Four dedicated tokens required")
    need(all(isinstance(v,str) and re.fullmatch(r"[\w.-]{1,4096}",v) for v in t.values()) and len(set(t.values()))==4,"Invalid tokens")
    need(isinstance(b,dict) and set(b)=={"coach","client","clientId"} and re.fullmatch(r"synthetic-[A-Za-z0-9_-]{1,89}",b.get("clientId","")),"Dedicated browser fixture required")
    for role in ("coach","client"):
        need(isinstance(b[role],dict) and set(b[role])=={"email","password"} and all(isinstance(v,str) and 0<len(v)<=1024 for v in b[role].values()),"Invalid browser input")
    return data
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=["prepare","verify-all","status"])
    p.add_argument("--run",type=int,required=True)
    p.add_argument("--offline-evidence",type=Path,required=True)
    p.add_argument("--review-dir",type=Path,required=True)
    p.add_argument("--public-config",type=Path)
    p.add_argument("--prior-zip",type=Path)
    p.add_argument("--authorize-synthetic-writes",action="store_true")
    a=p.parse_args();source=master.current_source()
    need(a.run>0,"Invalid run")
    verify_ci(gh("actions/runs/"+str(a.run)),gh("actions/runs/"+str(a.run)+"/jobs")["jobs"],source)
    offline=master.check_offline(a.offline_evidence,source)
    verify_ci_artifact(a.run,source,a.offline_evidence.read_bytes())
    folder=a.review_dir.resolve()
    need(folder!=master.ROOT and master.ROOT not in folder.parents,"Review directory must be outside repository")
    common=["--offline-evidence",str(a.offline_evidence.resolve())]
    def invoke(action,extra,payload=None):
        # Never echo inputs, environment, raw child errors or token contents.
        r=subprocess.run([sys.executable,str(HERE/"r12-master-operator.py"),action,*common,*extra],input=payload,stdout=None if action=="verify-browser" else subprocess.PIPE,stderr=subprocess.PIPE,cwd=master.ROOT)
        need(r.returncode==0,action+" blocked; inspect locally without disclosing credentials")
    if a.action=="prepare":
        need(a.prior_zip is not None and a.public_config is not None,"Prior ZIP and public config required")
        invoke("prepare",["--prior-zip",str(a.prior_zip.resolve()),"--public-config",str(a.public_config.resolve()),"--out",str(folder)])
        print("Prepared private review archive. HOLD. Candidate rules require separate explicit authorization before live tests.")
        return
    manifest=master.package.verify_review(folder)
    need(manifest["sourceCommit"]==source,"Review source mismatch");master.check_candidate_files(offline,manifest)
    def current():
        result={}
        for gate in GATES:
            path=folder/FILES[gate]
            if path.exists():
                validate_gate(gate,path,manifest);result[gate]="PASS evidence present"
            else:result[gate]="PENDING"
        return result
    if a.action=="status":
        print(json.dumps({"sourceCommit":source,"archiveSHA256":manifest["archiveSHA256"],"ciRun":a.run,"gates":current(),"manualVisualParity":"PENDING independent review","rollbackExecution":"NOT TESTED","approval":"NOT REQUESTED","deployment":"NOT EXECUTED","releaseEligible":False},indent=2));return
    need(a.authorize_synthetic_writes,"Explicit --authorize-synthetic-writes required for create-only sync and media")
    need(a.public_config is not None,"Public config required")
    need(not os.environ.get("FIRESTORE_EMULATOR_HOST") and not os.environ.get("FIREBASE_AUTH_EMULATOR_HOST"),"Emulator environment forbidden")
    existing=current()
    # Journal before write operations; ambiguous interruptions cannot silently retry.
    for gate in ("sync","media"):
        if existing[gate]=="PENDING":need(not (folder/("attempt-"+gate+".json")).exists(),"Previous write attempt unresolved: "+gate)
    raw=sys.stdin.buffer.read(60001);need(len(raw)<=60000,"Local input exceeds limit")
    data=validate_input(json.loads(raw));del raw
    for gate in GATES:
        if existing[gate]!="PENDING":print("Verified existing "+gate+" evidence; skipped execution.",flush=True);continue
        print("Executing "+gate+" gate locally.",flush=True)
        if gate in ("sync","media"):
            write_private(folder/("attempt-"+gate+".json"),{"sourceCommit":source,"archiveSHA256":manifest["archiveSHA256"],"gate":gate,"status":"ATTEMPTED; reconcile before retry if no evidence"})
        if gate=="infrastructure":
            r=subprocess.run(["node",str(HERE/"r12-infrastructure-preflight.mjs"),"CHECK-R12-READONLY-RELEASE",str(folder)],cwd=master.ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            need(r.returncode==0,"Infrastructure gate blocked")
        else:
            extra=["--review-dir",str(folder)]
            payload=data["browser"] if gate=="browser" else data["tokens"]
            if gate=="browser":extra+=["--public-config",str(a.public_config.resolve())]
            invoke("verify-"+gate,extra,json.dumps(payload).encode())
        validate_gate(gate,folder/FILES[gate],manifest)
        print("PASS: "+gate+" exact-candidate evidence.",flush=True)
    del data
    summary={"scope":"local evidence aggregation, not release approval","sourceCommit":source,"archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"],"ciRun":a.run,"gates":current(),"manualVisualParity":"PENDING independent review","rollbackExecution":"NOT TESTED","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED","status":"HOLD","releaseEligible":False}
    out=folder/"operational-acceptance-summary.json"
    if out.exists():need(json.loads(out.read_text())==summary,"Existing summary mismatch")
    else:write_private(out,summary)
    print("All five automated local gates have matching evidence. HOLD for independent visual parity, recovery proof and owner approval.")
if __name__=="__main__":
    try:main()
    except Exception as e:print("BLOCKED: "+type(e).__name__+". No release or deployment performed.",file=sys.stderr);sys.exit(1)
