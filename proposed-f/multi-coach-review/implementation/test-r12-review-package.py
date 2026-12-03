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
if __name__=="__main__":unittest.main()
