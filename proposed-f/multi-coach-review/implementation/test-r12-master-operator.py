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
 def test_actual_config_package_static_files_match_ci(self):
  hashes={n:"f"*64 for n in m.package.NAMES}
  e={"sourceCommit":"a"*40,"individualFileSHA256":hashes}
  manifest={"sourceCommit":"a"*40,"pages":{**hashes,"_worker.js":"e"*64}}
  m.check_candidate_files(e,manifest)
  for name in m.package.NAMES:
   if name!="_worker.js":
    with self.assertRaises(ValueError):m.check_candidate_files(e,{**manifest,"pages":{**manifest["pages"],name:"d"*64}})
 def test_firebase_read_evidence_exact_candidate(self):
  manifest={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64}
  e={**manifest,"scope":"actual Firebase read-only synthetic access; no writes or hosted browser verification","readAuthorization":"PASS","assertions":136,"releaseEligible":False,"deployment":"NOT EXECUTED"}
  m.verify_firebase_evidence(e,manifest)
  for change in [{"assertions":135},{"sourceCommit":"d"*40},{"readAuthorization":"FAIL"},{"releaseEligible":True}]:
   with self.assertRaises(ValueError):m.verify_firebase_evidence({**e,**change},manifest)
 def test_sync_evidence_exact_candidate(self):
  manifest={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64}
  e={**manifest,"scope":"actual Firebase create-only synthetic fixtures and revision updates; direct REST, not browser sync","synchronization":"PASS","assertions":202,"created":20,"updated":6,"syntheticFixturesRetained":True,"releaseEligible":False,"deployment":"NOT EXECUTED"}
  m.verify_sync_evidence(e,manifest)
  for change in [{"assertions":201},{"created":19},{"updated":5},{"archiveSHA256":"d"*64},{"releaseEligible":True}]:
   with self.assertRaises(ValueError):m.verify_sync_evidence({**e,**change},manifest)
 def test_browser_evidence_exact_candidate(self):
  manifest={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64}
  e={**manifest,"scope":"authenticated synthetic browser routes using exact locally intercepted candidate assets; not hosted deployment or pixel parity","browserAcceptance":"PASS","assertions":504,"sameTabAuthenticatedReloads":8,"signOutReloadChecks":4,"sessionPersistence":"PASS","releaseEligible":False,"deployment":"NOT EXECUTED"}
  m.verify_browser_evidence(e,manifest)
  for change in [{"assertions":503},{"sourceCommit":"d"*40},{"browserAcceptance":"FAIL"},{"releaseEligible":True},{"sameTabAuthenticatedReloads":7},{"signOutReloadChecks":3},{"sessionPersistence":"FAIL"}]:
   with self.assertRaises(ValueError):m.verify_browser_evidence({**e,**change},manifest)
if __name__=="__main__":unittest.main()
