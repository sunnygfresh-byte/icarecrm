import importlib.util,tempfile,unittest
from pathlib import Path
from zipfile import ZipFile
s=importlib.util.spec_from_file_location("pack",Path(__file__).with_name("prepare-r12-review-package.py"))
p=importlib.util.module_from_spec(s);s.loader.exec_module(p)
class PackageTests(unittest.TestCase):
 def test_inventory_and_reproducible_archive(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);pages=root/"pages";pages.mkdir()
   for n in p.NAMES:(pages/n).write_text("fixture "+n)
   a=root/"a.zip";b=root/"b.zip"
   self.assertEqual(p.archive_pages(pages,a),p.archive_pages(pages,b))
   self.assertEqual(a.read_bytes(),b.read_bytes())
   with ZipFile(a) as z:self.assertEqual(sorted(z.namelist()),p.NAMES)
   (pages/"candidate.rules").write_text("not a Pages file")
   with self.assertRaises(ValueError):p.inventory(pages)
   (pages/"candidate.rules").unlink()
   (pages/"_worker.js").write_text("synthetic-offline-only")
   with self.assertRaises(ValueError):p.inventory(pages)
   (pages/"_worker.js").write_text("-----BEGIN PRIVATE KEY-----")
   with self.assertRaises(ValueError):p.inventory(pages)
 def test_symlink_rejected(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);pages=root/"pages";pages.mkdir()
   for n in p.NAMES:(pages/n).write_text("fixture "+n)
   (pages/"_worker.js").unlink()
   (pages/"_worker.js").symlink_to(pages/"coach.js")
   with self.assertRaises(ValueError):p.inventory(pages)
 def test_review_manifest_and_tamper_detection(self):
  import json
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as t:
   out=Path(t);pages=out/"pages";pages.mkdir()
   for n in p.NAMES:(pages/n).write_text("fixture "+n)
   archive=out/"multi-coach-pages.REVIEW-ONLY.zip"
   files=p.archive_pages(pages,archive)
   (out/"candidate.rules").write_text("candidate fixture")
   (out/"previous.rules").write_text("previous fixture")
   previous=p.digest(out/"previous.rules")
   manifest={"status":"HOLD","releaseEligible":False,"sourceCommit":"a"*40,"targetProject":"icare-beta-v4","targetPages":"icare-beta-v4-multi","designSHA256":p.DESIGN,"previousArchiveSHA256":p.PRIOR,"previousRulesSHA256":previous,"archiveSHA256":p.digest(archive),"candidateRulesSHA256":p.digest(out/"candidate.rules"),"pages":files}
   path=out/"release-review-manifest.json"
   path.write_text(json.dumps(manifest))
   with patch.object(p,"ACTIVE",previous):
    p.verify_review(out)
    path.write_text(json.dumps({**manifest,"releaseEligible":True}))
    with self.assertRaises(ValueError):p.verify_review(out)
    path.write_text(json.dumps(manifest))
    (out/"candidate.rules").write_text("tampered")
    with self.assertRaises(ValueError):p.verify_review(out)
if __name__=="__main__":unittest.main()
