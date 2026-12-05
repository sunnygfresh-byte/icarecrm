import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("proof",Path(__file__).with_name("r12-a16-package-proof.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class ConfigTests(unittest.TestCase):
 def test_sdk_examples_do_not_contaminate_named_config(self):
  k="AIza"+"a"*30;i="1:123:web:abcdef"
  s='let example={apiKey:"AIza'+'b'*30+'",appId:"1:456:web:abcd"}; const cfg={apiKey:"'+k+'",authDomain:"icare-beta-v4.firebaseapp.com",projectId:"icare-beta-v4",appId:"'+i+'"};'
  self.assertEqual(p.extract_config(s),dict(apiKey=k,appId=i,authDomain="icare-beta-v4.firebaseapp.com",projectId="icare-beta-v4"))
 def test_missing_or_conflicting_beta_config_fails_closed(self):
  s=lambda k:'{apiKey:"AIza'+k*30+'",authDomain:"icare-beta-v4.firebaseapp.com",projectId:"icare-beta-v4",appId:"1:123:web:abcdef"}'
  for v in ["{}",s("a")+s("b"),s("a").replace("projectId","other")]:
   with self.assertRaises(p.SafeGateError):p.extract_config(v)
 def test_exact_retained_evidence(self):
  import io,zipfile,json
  raw=p.pinned_evidence_bytes()
  self.assertEqual(len(raw),1457)
  with zipfile.ZipFile(io.BytesIO(raw)) as z:
   self.assertIsNone(z.testzip())
   self.assertEqual(sorted(z.namelist()),["r12-dependency-audit.json","r12-offline-evidence.json"])
   v=json.loads(z.read("r12-offline-evidence.json"))
   self.assertEqual(v["sourceCommit"],p.SOURCE)
   self.assertIs(v["releaseEligible"],False)
 def test_file_difference_reports_missing_extra_and_changed(self):
  self.assertEqual(p.mismatches({"a":"1"},{"a":"1"}),{})
  self.assertEqual(p.mismatches({"a":"2","c":"3"},{"a":"1","b":"4"}),{"a":{"expected":"1","actual":"2"},"b":{"expected":"4","actual":None},"c":{"expected":None,"actual":"3"}})
if __name__=="__main__":unittest.main()
