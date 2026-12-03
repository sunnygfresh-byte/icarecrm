#!/usr/bin/env python3
"""Create an integrity-checked review bundle from the authenticated operator's staged R12 build.
No deploy, no rules writes, no release publication. The manifest always marks HOLD.
"""
import argparse, hashlib, json, os, re, stat, subprocess, tempfile
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
NAMES=sorted("404.html _headers _routes.json _worker.js approved-client.html client.html client.js coach.html coach.js harness.css index.html scoped-coach.html".split())
PRIOR="2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707"
ACTIVE="f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd"
DESIGN="c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289"
ROOT=Path(__file__).resolve().parents[3]
HERE=Path(__file__).resolve().parent
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(path):return sha(path.read_bytes())
def inventory(pages):
    if sorted(p.name for p in pages.iterdir())!=NAMES:raise ValueError("Unexpected Pages file inventory")
    result={}
    for name in NAMES:
        p=pages/name
        if p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<20_000_000:raise ValueError("Invalid Pages entry: "+name)
        raw=p.read_bytes()
        if b"synthetic-offline-only" in raw or b"__BETA_FIREBASE_WEB_KEY__" in raw:raise ValueError("Offline or unresolved runtime marker: "+name)
        if b"-----BEGIN PRIVATE KEY-----" in raw:raise ValueError("Private key marker: "+name)
        result[name]=sha(raw)
    return result
def archive_pages(pages,output):
    expected=inventory(pages)
    with ZipFile(output,"x",compression=ZIP_DEFLATED,compresslevel=9) as z:
        for name in NAMES:
            info=ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.create_system=3
            info.external_attr=(stat.S_IFREG|0o644)<<16
            info.compress_type=ZIP_DEFLATED
            z.writestr(info,(pages/name).read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)
    with ZipFile(output) as z:
        if sorted(z.namelist())!=NAMES or z.testzip() is not None:raise ValueError("Archive integrity failure")
        if {n:sha(z.read(n)) for n in NAMES}!=expected:raise ValueError("Archive content mismatch")
    return expected
def verify_archive(z):
    entries=z.infolist()
    if sorted(i.filename for i in entries)!=NAMES or any(i.is_dir() or stat.S_ISLNK(i.external_attr>>16) or not 0<i.file_size<20_000_000 or i.flag_bits&1 for i in entries):raise ValueError("Invalid archive entries")
    hashes={}
    for name in NAMES:
        raw=z.read(name)
        if any(marker in raw for marker in (b"synthetic-offline-only",b"__BETA_FIREBASE_WEB_KEY__",b"-----BEGIN PRIVATE KEY-----",b"-----BEGIN RSA PRIVATE KEY-----",b"-----BEGIN EC PRIVATE KEY-----")):raise ValueError("Unsafe package marker")
        hashes[name]=sha(raw)
    return hashes
def verify_review(out):
    manifest=json.loads((out/"release-review-manifest.json").read_text(encoding="utf-8"))
    if manifest.get("status")!="HOLD" or manifest.get("releaseEligible") is not False:raise ValueError("Review manifest must remain HOLD")
    if manifest.get("targetProject")!="icare-beta-v4" or manifest.get("targetPages")!="icare-beta-v4-multi":raise ValueError("Unexpected target")
    if manifest.get("designSHA256")!=DESIGN or manifest.get("previousArchiveSHA256")!=PRIOR or manifest.get("previousRulesSHA256")!=ACTIVE:raise ValueError("Baseline mismatch")
    if not re.fullmatch("[a-f0-9]{40}",manifest.get("sourceCommit","")):raise ValueError("Missing source commit")
    archive=out/"multi-coach-pages.REVIEW-ONLY.zip"
    if digest(archive)!=manifest.get("archiveSHA256"):raise ValueError("Archive hash mismatch")
    if digest(out/"candidate.rules")!=manifest.get("candidateRulesSHA256") or digest(out/"previous.rules")!=ACTIVE:raise ValueError("Rules hash mismatch")
    with ZipFile(archive) as z:
        if verify_archive(z)!=manifest.get("pages"):raise ValueError("Page hash mismatch")
    return manifest
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--prior-zip",type=Path,required=True)
    p.add_argument("--public-config",type=Path,required=True)
    p.add_argument("--active-rules",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    out=args.out.resolve()
    if out==ROOT or ROOT in out.parents:raise SystemExit("Output must be outside the repository")
    if out.exists():raise SystemExit("Output directory already exists")
    if digest(args.prior_zip)!=PRIOR or digest(args.active_rules)!=ACTIVE:raise SystemExit("Pinned input mismatch. Reconcile with the authorized operator; do not change pins to force a build.")
    if subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=ROOT,text=True).strip():raise SystemExit("Commit tracked source changes first")
    source=subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    if not re.fullmatch("[a-f0-9]{40}",source):raise SystemExit("Invalid source SHA")
    out.mkdir(mode=0o700)
    with tempfile.TemporaryDirectory(prefix="icare-r12-package-") as tmp:
        pages=Path(tmp)/"pages"
        subprocess.run(["node",str(HERE/"build-r12-integrated.mjs"),str(args.prior_zip.resolve()),str(args.public_config.resolve()),str(args.active_rules.resolve()),str(pages)],check=True,cwd=ROOT)
        archive=out/"multi-coach-pages.REVIEW-ONLY.zip"
        files=archive_pages(pages,archive)
        rules=Path(str(pages)+".rules").read_bytes()
        for name,data in (("candidate.rules",rules),("previous.rules",args.active_rules.read_bytes())):
            fd=os.open(out/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,"wb") as f:f.write(data)
        manifest={"format":1,"status":"HOLD","releaseEligible":False,"sourceCommit":source,"targetProject":"icare-beta-v4","targetPages":"icare-beta-v4-multi","designSHA256":DESIGN,"previousArchiveSHA256":PRIOR,"previousRulesSHA256":ACTIVE,"candidateRulesSHA256":sha(rules),"archiveSHA256":digest(archive),"pages":files,"pending":["complete native dashboard, profile, resources and administration integration and browser verification","authenticated client PNG/PDF upload and retrieval and consent withdrawal on actual provider","connected design parity and final regression on the exact candidate","reviewed rules diff and rollback plan","owner approval of exact candidate"]}
        (out/"release-review-manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    verify_review(out)
    print("Prepared integrity-checked REVIEW ONLY package. HOLD. No provider changes, publication or approval.")
if __name__=="__main__":main()
