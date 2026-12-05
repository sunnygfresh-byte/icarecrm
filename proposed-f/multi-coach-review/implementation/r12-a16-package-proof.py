#!/usr/bin/env python3
"""Build the exact accepted A15 source twice, verify hashes, retain redacted HOLD evidence only.
No provider connection or deployment. Pinned baseline rules are NOT live rules evidence.
"""
import argparse, base64, hashlib, importlib.util, io, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
SOURCE="f8de6bb28a7316511f5a9e8931bced81df55a7e9"
RUN=47484735534
REPO="sunnygfresh-byte/icarecrm"
BRANCH="v4-r12-proposal-f-visual-repair-a2"
WORKFLOW=".github/workflows/r12-combined-engineering-review.yml"
PRIOR="2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707"
ACTIVE="f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd"
class SafeGateError(ValueError):pass
def need(ok,msg):
    if not ok:raise SafeGateError(msg)
def stage(name):print("A16 stage: "+name,flush=True)
def sha(b):return hashlib.sha256(b).hexdigest()
def gh(endpoint,raw=False):
    b=subprocess.check_output(["gh","api","repos/"+REPO+"/"+endpoint],stderr=subprocess.DEVNULL)
    return b if raw else json.loads(b)
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def pinned_evidence_bytes():
    # Exact, independently downloaded redacted A15 artifact bytes, not a
    # reconstructed manifest. Cross-run signed ZIP redirects fail in CI.
    raw=base64.b64decode((Path(__file__).with_name("a15-offline-evidence.zip.b64")).read_text().strip(),validate=True)
    need(len(raw)==1457 and sha(raw)=="62b98a0508703b3255de8a6bf58eb6abf09ff142c37a5ac8bc523762732b5371","Pinned evidence bytes changed")
    return raw
def evidence(impl):
    op=load(impl/"r12-operational-acceptance.py","operational")
    # A15 is the exact, specifically authorized visual repair branch, not main.
    op.BRANCH=BRANCH
    stage("A15 CI provenance")
    run=gh("actions/runs/"+str(RUN));jobs=gh("actions/runs/"+str(RUN)+"/jobs")["jobs"]
    try:op.verify_ci(run,jobs,SOURCE)
    except ValueError as e:raise SafeGateError("A15 CI provenance: "+str(e)) from None
    stage("A15 retained evidence metadata")
    items=gh("actions/runs/"+str(RUN)+"/artifacts?per_page=100")["artifacts"]
    found=[x for x in items if x["name"]=="r12-offline-evidence-"+SOURCE and not x["expired"]]
    need(len(found)==1,"Unique A15 evidence missing")
    a=found[0];need(0<a["size_in_bytes"]<=10_000_000,"Evidence size")
    need(a["id"]==15918007408 and a["digest"]=="sha256:62b98a0508703b3255de8a6bf58eb6abf09ff142c37a5ac8bc523762732b5371","Unexpected A15 evidence artifact identity")
    stage("A15 artifact byte integrity")
    # Still verify the live original run and artifact metadata above, then
    # compare the exact retained binary bytes rather than re-fetch a failing redirect.
    raw=pinned_evidence_bytes()
    need(len(raw)<=10_000_000 and a["digest"]=="sha256:"+sha(raw),"A15 evidence ZIP byte digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        local=z.read("r12-offline-evidence.json")
    try:audit=op.verify_artifact_bytes(a,raw,SOURCE,local)
    except ValueError as e:raise SafeGateError("A15 evidence validation: "+str(e)) from None
    stage("A15 evidence verified")
    return op,local,audit
def extract_config(s):
    # The bundled SDK can contain other example app identifiers. Prefer values
    # assigned to the named Firebase config fields near the exact beta domain.
    field=lambda name,pattern: re.compile(r'(?<![\w$])(?:["\x27]'+name+r'["\x27]|'+name+r')\s*:\s*["\x27]('+pattern+r')["\x27]')
    key=field("apiKey",r"AIza[A-Za-z0-9_-]{20,60}")
    app=field("appId",r"1:\d+:web:[a-f0-9]+")
    domain=field("authDomain",r"icare-beta-v4\.firebaseapp\.com")
    project=field("projectId",r"icare-beta-v4")
    candidates=set()
    for m in domain.finditer(s):
        for start,end in [(s.rfind("{",max(0,m.start()-800),m.start()),s.find("}",m.end(),min(len(s),m.end()+800)))]:
            if start<0 or end<0:continue
            block=s[start:end+1]
            keys=set(key.findall(block));ids=set(app.findall(block))
            if project.search(block) and len(keys)==len(ids)==1:candidates.add((next(iter(keys)),next(iter(ids))))
    if not candidates:
        keys=set(key.findall(s));ids=set(app.findall(s))
        if domain.search(s) and project.search(s) and len(keys)==len(ids)==1:candidates.add((next(iter(keys)),next(iter(ids))))
    need(len(candidates)==1,"Pinned beta web config ambiguous or missing; requires authorized config reconciliation")
    k,i=next(iter(candidates))
    return dict(apiKey=k,appId=i,authDomain="icare-beta-v4.firebaseapp.com",projectId="icare-beta-v4")
def public_config(prior):
    with zipfile.ZipFile(prior) as z:
        need(z.testzip() is None,"Pinned archive invalid")
        cfg=[extract_config(z.read(name).decode("utf8")) for name in ("client.js","coach.js")]
        need(cfg[0]==cfg[1],"Coach/client Firebase config mismatch")
        return cfg[0]
def mismatches(actual,expected):
    return {name:{"expected":expected.get(name),"actual":actual.get(name)} for name in sorted(set(actual)|set(expected)) if actual.get(name)!=expected.get(name)}
def offline_rehearsal(impl,prior,t,accepted,report_path):
    # Reproduce the exact A15 synthetic build path, never relabel synthetic
    # rules as live or relax the actual package builder's active-rules pin.
    # Execute the accepted staging prefix only; the A15 regression report
    # already binds every output file and the candidate rules by SHA-256.
    source=(impl/"r12-combined-offline.mjs").read_text()
    anchor=" // Early A2 review is intentionally separate from full acceptance."
    need(source.count(anchor)==1,"Accepted staging anchor changed")
    prefix=source.split(anchor)[0]
    tail="""
 const destination=resolve(process.argv[3]);
 assert(!existsSync(destination),'Rehearsal destination already exists');
 cpSync(candidate,destination,{recursive:true,errorOnExist:true,force:false});
 cpSync(rules,destination+'.rules',{errorOnExist:true,force:false});
 }finally{rmSync(tmp,{recursive:true,force:true});}
"""
    # A15 executed from the repository root, not the implementation folder.
    # esbuild emits source-path comments relative to cwd. Preserve that cwd
    # while keeping import.meta.url and relative imports anchored in impl.
    code="import {cpSync,existsSync} from 'node:fs';\n"+prefix+tail
    manifests=[]
    report=json.loads(report_path.read_text())
    report["rehearsals"]=[]
    repo_root=impl.parents[2]
    need((repo_root/".git").exists(),"Accepted checkout root missing")
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf8",suffix=".mjs",prefix=".a16-rehearsal-",dir=impl,delete=False) as f:
        f.write(code);entry=Path(f.name)
    try:
        for label in ("one","two"):
            stage("offline reproducibility rehearsal "+label)
            dest=t/("offline-"+label)
            subprocess.run(["node",str(entry),str(prior),str(dest)],cwd=repo_root,check=True)
            files={p.name:sha(p.read_bytes()) for p in dest.iterdir() if p.is_file()}
            diffs=mismatches(files,accepted["individualFileSHA256"])
            row={"build":label,"workingDirectory":"accepted repository root","files":files,"fileDifferences":diffs}
            report["rehearsals"].append(row)
            report_path.write_text(json.dumps(report,indent=2)+"\n")
            if diffs:print("A16 file checksum differences: "+json.dumps(diffs,sort_keys=True),flush=True)
            need(not diffs,"Offline rehearsal differs: "+", ".join(diffs))
            ruleshash=sha(Path(str(dest)+".rules").read_bytes())
            row["rulesSHA256"]=ruleshash
            report_path.write_text(json.dumps(report,indent=2)+"\n")
            need(ruleshash==accepted["rulesSHA256"],"Offline candidate rules differ from A15")
            archive=t/("offline-"+label+".zip")
            with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
                for f in sorted(dest.iterdir()):
                    info=zipfile.ZipInfo(f.name,(1980,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16
                    z.writestr(info,f.read_bytes())
            row["zipSHA256"]=sha(archive.read_bytes())
            report_path.write_text(json.dumps(report,indent=2)+"\n")
            need(row["zipSHA256"]==accepted["zipSHA256"],"Offline ZIP differs from A15 tested digest")
            manifests.append({"archiveSHA256":row["zipSHA256"],"pages":files,"candidateRulesSHA256":ruleshash})
    finally:entry.unlink(missing_ok=True)
    need(manifests[0]==manifests[1],"Offline rehearsal builds differ")
    return manifests[0]
def main():
    p=argparse.ArgumentParser();p.add_argument("--tested",type=Path,required=True);p.add_argument("--prior-zip",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
    tested=a.tested.resolve();prior=a.prior_zip.resolve();out=a.out.resolve()
    stage("exact A15 checkout and pinned baseline")
    need(subprocess.check_output(["git","rev-parse","HEAD"],cwd=tested,text=True).strip()==SOURCE,"Wrong source checkout")
    need(sha(prior.read_bytes())==PRIOR,"Pinned prior archive changed")
    impl=tested/"proposed-f/multi-coach-review/implementation"
    op,local,audit=evidence(impl)
    out.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="r12-a16-private-") as t:
        t=Path(t);ep=t/"offline.json";ep.write_bytes(local)
        stage("offline evidence schema and public web configuration")
        try:accepted=op.master.check_offline(ep,SOURCE)
        except ValueError as e:raise SafeGateError("Offline evidence: "+str(e)) from None
        cfg=t/"public-config.json";cfg.write_text(json.dumps(public_config(prior)),encoding="utf8")
        stage("reconstruct previous pinned rules")
        rules=t/"baseline.rules"
        source_rules=tested/"proposed-f/multi-coach-review/rules.mjs"
        # Reconstruct pinned previous rules locally, never represent as live rules.
        rules.write_bytes(subprocess.check_output(["node","--input-type=module","-e","import {multiCoachRules} from "+json.dumps(source_rules.as_uri())+";process.stdout.write(await multiCoachRules());"],cwd=tested))
        reconstructed=sha(rules.read_bytes())
        if reconstructed!=ACTIVE:
            # This is a real live-package blocker, not an application failure.
            # Preserve it explicitly in the retained HOLD report before any
            # rehearsal. Never use this rules file for the live package path.
            report={"scope":"A15 exact offline build rehearsal only; actual release packaging BLOCKED","sourceCommit":SOURCE,"orchestrationCommit":os.environ.get("GITHUB_SHA"),"ciRun":RUN,"ciEvidence":audit,"designSHA256":accepted["designSHA256"],"expectedPreviousLiveRulesSHA256":ACTIVE,"reconstructedOfflineRulesSHA256":reconstructed,"liveRulesBaseline":"MISMATCH; authorized read-only live rules retrieval/reconciliation required","actualReleasePackage":"BLOCKED","liveFirebase":"NOT TESTED","liveCloudinary":"NOT TESTED","backupRestore":"NOT TESTED","deployment":"NOT EXECUTED","approval":"NOT REQUESTED","releaseEligible":False,"status":"HOLD","offlineReproducibility":"PENDING"}
            path=out/"a16-package-evidence.HOLD.json"
            path.write_text(json.dumps(report,indent=2)+"\n")
            print("HOLD: previous live rules pin differs from source reconstruction. No live package will be created.",flush=True)
            result=offline_rehearsal(impl,prior,t,accepted,path)
            report=json.loads(path.read_text())
            report.update({"offlineReproducibility":"PASS","offlineArchiveSHA256":result["archiveSHA256"],"offlineCandidateRulesSHA256":result["candidateRulesSHA256"],"offlinePageSHA256":result["pages"]})
            path.write_text(json.dumps(report,indent=2)+"\n")
            print("PASS: A15 offline package reproduced twice. Actual release package remains BLOCKED pending exact live rules baseline.",flush=True)
            return
        manifests=[]
        for label in ("one","two"):
            stage("deterministic build "+label)
            dest=t/label
            subprocess.run([sys.executable,str(impl/"prepare-r12-review-package.py"),"--prior-zip",str(prior),"--public-config",str(cfg),"--active-rules",str(rules),"--out",str(dest)],cwd=tested,check=True)
            m=op.master.package.verify_review(dest)
            try:op.master.check_candidate_files(accepted,m)
            except ValueError as e:raise SafeGateError("Tested static hashes: "+str(e)) from None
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
    except SafeGateError as e:
        print("BLOCKED: "+str(e)+". No deployment or rules change.",file=sys.stderr);sys.exit(1)
    except Exception as e:
        print("BLOCKED: "+type(e).__name__+"; inspect redacted stage output. No deployment or rules change.",file=sys.stderr);sys.exit(1)
