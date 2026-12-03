import importlib.util,unittest,tempfile,json
from pathlib import Path
spec=importlib.util.spec_from_file_location("master",Path(__file__).with_name("r12-master-operator.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Master(unittest.TestCase):
 def test_live_evidence_must_match_exact_candidate(self):
  manifest={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64}
  e={**manifest,"scope":"local execution of exact packaged Worker against real authorized Firebase and Cloudinary","mediaConsent":"PASS","releaseEligible":False,"deployment":"NOT TESTED"}
  m.check_live(e,manifest)
  for change in [{"archiveSHA256":"d"*64},{"sourceCommit":"d"*40},{"candidateRulesSHA256":"d"*64},{"mediaConsent":"FAIL"},{"releaseEligible":True},{"deployment":"PASS"}]:
   with self.assertRaises(ValueError):m.check_live({**e,**change},manifest)
 def test_offline_evidence_rejects_wrong_source_or_deployable_marker(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t)/"e.json";source="a"*40
   e={"scope":"offline-only; not deployable","releaseEligible":False,"sourceCommit":source,"designSHA256":m.package.DESIGN,"files":m.package.NAMES,"individualFileSHA256":{n:"f"*64 for n in m.package.NAMES}}
   p.write_text(json.dumps(e));m.check_offline(p,source)
   for change in [{"sourceCommit":"b"*40},{"releaseEligible":True},{"designSHA256":"b"*64},{"files":[]},{"individualFileSHA256":{}}]:
    p.write_text(json.dumps({**e,**change}))
    with self.assertRaises(ValueError):m.check_offline(p,source)
if __name__=="__main__":unittest.main()
