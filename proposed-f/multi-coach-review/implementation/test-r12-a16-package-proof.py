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
if __name__=="__main__":unittest.main()
