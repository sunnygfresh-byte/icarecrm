"""Single operator entrypoint for R12 preparation and real-provider verification.
No release publication, rules mutation, deployment, or approval. All outputs remain private HOLD evidence.
"""
import argparse,importlib.util,json,os,re,subprocess,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
spec=importlib.util.spec_from_file_location("package",HERE/"prepare-r12-review-package.py")
package=importlib.util.module_from_spec(spec);spec.loader.exec_module(package)
def require(condition,message):
 if not condition:raise ValueError(message)
def current_source():
 return subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
def check_offline(path,source):
 evidence=json.loads(path.read_text(encoding="utf8"))
 require(evidence.get("scope")=="offline-only; not deployable" and evidence.get("releaseEligible") is False,"Wrong offline evidence")
 require(evidence.get("sourceCommit")==source and evidence.get("designSHA256")==package.DESIGN,"Offline evidence is from another source or design")
 require(sorted(evidence.get("files",[]))==package.NAMES,"Offline file inventory mismatch")
 require(sorted(evidence.get("individualFileSHA256",{}))==package.NAMES,"Offline file hash inventory mismatch")
 require(all(isinstance(v,str) and re.fullmatch("[a-f0-9]{64}",v) for v in evidence["individualFileSHA256"].values()),"Invalid offline file hash")
 return evidence
def check_candidate_files(evidence,manifest):
 require(evidence["sourceCommit"]==manifest["sourceCommit"],"Candidate source mismatch")
 # The Worker uses a synthetic key in CI and the verified public Firebase config locally.
 # All other staged assets must be identical; actual active rules need separate review.
 require(set(manifest["pages"])==set(evidence["individualFileSHA256"]),"Candidate inventory mismatch")
 for name in package.NAMES:
  if name!="_worker.js":require(evidence["individualFileSHA256"][name]==manifest["pages"][name],"Candidate differs from tested static file: "+name)
def check_live(evidence,manifest):
 require(evidence.get("scope")=="local execution of exact packaged Worker against real authorized Firebase and Cloudinary","Unexpected live evidence scope")
 require(evidence.get("sourceCommit")==manifest["sourceCommit"] and evidence.get("archiveSHA256")==manifest["archiveSHA256"] and evidence.get("candidateRulesSHA256")==manifest["candidateRulesSHA256"],"Live evidence is for a different package")
 require(evidence.get("mediaConsent")=="PASS" and evidence.get("releaseEligible") is False and evidence.get("deployment")=="NOT TESTED","Live media gates not verified")
def verify_firebase_evidence(e,manifest):
 require(e.get("scope")=="actual Firebase read-only synthetic access; no writes or hosted browser verification","Unexpected Firebase evidence scope")
 require(all(e.get(k)==manifest[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")),"Firebase evidence belongs to another candidate")
 require(e.get("readAuthorization")=="PASS" and e.get("assertions")==136 and e.get("releaseEligible") is False and e.get("deployment")=="NOT EXECUTED","Incomplete Firebase read evidence")
def verify_sync_evidence(e,manifest):
 require(e.get("scope")=="actual Firebase create-only synthetic fixtures and revision updates; direct REST, not browser sync","Unexpected sync evidence scope")
 require(all(e.get(k)==manifest[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")),"Sync evidence belongs to another candidate")
 require(e.get("synchronization")=="PASS" and e.get("assertions")==202 and e.get("created")==20 and e.get("updated")==6 and e.get("syntheticFixturesRetained") is True and e.get("releaseEligible") is False and e.get("deployment")=="NOT EXECUTED","Incomplete sync evidence")
def verify_browser_evidence(e,manifest):
 require(e.get("scope")=="authenticated synthetic browser routes using exact locally intercepted candidate assets; not hosted deployment or pixel parity","Unexpected browser evidence scope")
 require(all(e.get(k)==manifest[k] for k in ("sourceCommit","archiveSHA256","candidateRulesSHA256")),"Browser evidence belongs to another candidate")
 require(e.get("browserAcceptance")=="PASS" and e.get("assertions")==504 and e.get("releaseEligible") is False and e.get("deployment")=="NOT EXECUTED","Incomplete browser evidence")
 require(e.get("sessionPersistence")=="PASS" and e.get("sameTabAuthenticatedReloads")==8 and e.get("signOutReloadChecks")==4,"Authenticated session reload and sign-out evidence missing")
def main():
 p=argparse.ArgumentParser(description=__doc__)
 commands=p.add_subparsers(dest="action",required=True)
 prepare=commands.add_parser("prepare")
 for name in ("offline-evidence","prior-zip","public-config","out"):prepare.add_argument("--"+name,type=Path,required=True)
 verify=commands.add_parser("verify-media")
 for name in ("offline-evidence","review-dir"):verify.add_argument("--"+name,type=Path,required=True)
 firebase=commands.add_parser("verify-firebase")
 for name in ("offline-evidence","review-dir"):firebase.add_argument("--"+name,type=Path,required=True)
 sync=commands.add_parser("verify-sync")
 for name in ("offline-evidence","review-dir"):sync.add_argument("--"+name,type=Path,required=True)
 browser=commands.add_parser("verify-browser")
 for name in ("offline-evidence","review-dir","public-config"):browser.add_argument("--"+name,type=Path,required=True)
 status=commands.add_parser("status")
 for name in ("offline-evidence","review-dir"):status.add_argument("--"+name,type=Path,required=True)
 args=p.parse_args();source=current_source();offline=check_offline(args.offline_evidence,source)
 if args.action=="prepare":
  run=subprocess.run(["node",str(HERE/"prepare-r12-operator.mjs"),"PREPARE-R12-REVIEW",str(args.prior_zip.resolve()),str(args.public_config.resolve()),str(args.out.resolve())],cwd=ROOT)
  require(run.returncode==0,"Read-only operator preparation blocked")
  check_candidate_files(offline,package.verify_review(args.out))
  print("PREPARED: exact-source review archive. HOLD. Live rules authorization still required.")
  return
 folder=args.review_dir.resolve()
 manifest=package.verify_review(folder)
 require(manifest["sourceCommit"]==source,"Review archive is not from current source")
 check_candidate_files(offline,manifest)
 evidence_path=folder/"live-media-evidence.json"
 if args.action=="verify-browser":
  verify_firebase_evidence(json.loads((folder/"live-firebase-read-evidence.json").read_text()),manifest)
  verify_sync_evidence(json.loads((folder/"live-firebase-sync-evidence.json").read_text()),manifest)
  require(not (folder/"live-browser-evidence.json").exists(),"Existing browser evidence")
  result=subprocess.run([sys.executable,str(HERE/"r12_live_browser_operator.py"),str(folder),str(args.public_config.resolve())],cwd=ROOT)
  require(result.returncode==0,"Authenticated browser acceptance blocked")
  verify_browser_evidence(json.loads((folder/"live-browser-evidence.json").read_text()),manifest)
  return
 if args.action=="verify-sync":
  firebase_path=folder/"live-firebase-read-evidence.json"
  verify_firebase_evidence(json.loads(firebase_path.read_text()),manifest)
  require(not (folder/"live-firebase-sync-evidence.json").exists(),"Existing synchronization evidence; do not repeat writes")
  result=subprocess.run(["node",str(HERE/"r12-live-firebase-sync-operator.mjs"),"VERIFY-R12-CREATE-ONLY-SYNTHETIC-SYNC",str(folder)],cwd=ROOT)
  require(result.returncode==0,"Live synthetic synchronization verification blocked")
  verify_sync_evidence(json.loads((folder/"live-firebase-sync-evidence.json").read_text()),manifest)
  return
 if args.action=="verify-firebase":
  result=subprocess.run(["node",str(HERE/"r12-live-firebase-read-operator.mjs"),"VERIFY-R12-DEDICATED-SYNTHETIC-READS",str(folder)],cwd=ROOT)
  require(result.returncode==0,"Live read-only Firebase verification blocked")
  verify_firebase_evidence(json.loads((folder/"live-firebase-read-evidence.json").read_text()),manifest)
  return
 if args.action=="verify-media":
  require(not evidence_path.exists(),"Live evidence already exists; use a new review directory for a fresh run")
  # ID tokens are passed exclusively through inherited stdin. Child output is captured
  # and only an exact redacted result is retained. Never print an arbitrary error payload.
  run=subprocess.run(["node",str(HERE/"r12-live-media-operator.mjs"),"VERIFY-R12-DEDICATED-SYNTHETIC-MEDIA",str(folder)],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
  if run.returncode:
   print("BLOCKED: authenticated media operator did not pass. Check dedicated synthetic consent is off and inspect locally without logging tokens.",file=sys.stderr)
   sys.exit(1)
  result=json.loads(run.stdout.strip().splitlines()[-1]);check_live(result,manifest)
  fields={k:result[k] for k in ("scope","sourceCommit","archiveSHA256","candidateRulesSHA256","mediaConsent","deployment","releaseEligible")}
  fd=os.open(evidence_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
  with os.fdopen(fd,"w") as f:json.dump(fields,f,indent=2);f.write("\n")
  print("PASS: actual Cloudinary media evidence retained for exact candidate. HOLD.")
 else:
  firebase_path=folder/"live-firebase-read-evidence.json";firebase_verified=False
  if firebase_path.exists():verify_firebase_evidence(json.loads(firebase_path.read_text()),manifest);firebase_verified=True
  sync_path=folder/"live-firebase-sync-evidence.json";sync_verified=False
  if sync_path.exists():verify_sync_evidence(json.loads(sync_path.read_text()),manifest);sync_verified=True
  browser_path=folder/"live-browser-evidence.json";browser_verified=False
  if browser_path.exists():verify_browser_evidence(json.loads(browser_path.read_text()),manifest);browser_verified=True
  verified=False
  if evidence_path.exists():check_live(json.loads(evidence_path.read_text()),manifest);verified=True
  print(json.dumps({"sourceCommit":source,"archiveSHA256":manifest["archiveSHA256"],"candidateRulesSHA256":manifest["candidateRulesSHA256"],"offlineAcceptance":"matching evidence file; verify run in GitHub","liveMedia":"PASS evidence present" if verified else "PENDING","liveFirebaseReads":"PASS evidence present" if firebase_verified else "PENDING","liveFirebaseSync":"PASS evidence present" if sync_verified else "PENDING","liveBrowserRoutes":"PASS evidence present" if browser_verified else "PENDING","fullConnectedParity":"REQUIRES INDEPENDENT AUTHENTICATED REVIEW","rollback":"REQUIRES VERIFIED LIVE RESTORE PLAN","ownerApproval":"NOT REQUESTED","deployment":"NOT EXECUTED","status":"HOLD","releaseEligible":False},indent=2))
if __name__=="__main__":
 try:main()
 except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:
  print("BLOCKED: "+type(exc).__name__,file=sys.stderr);sys.exit(1)
