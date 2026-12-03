import importlib.util,unittest,tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("op",Path(__file__).with_name("r12-operational-acceptance.py"))
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)
class Tests(unittest.TestCase):
 def test_ci_exact_source_success_and_both_jobs(self):
  sha="a"*40
  r={"head_sha":sha,"head_branch":o.BRANCH,"path":o.WORKFLOW,"event":"push","status":"completed","conclusion":"success","head_repository":{"full_name":o.REPO}}
  jobs=[{"name":n,"status":"completed","conclusion":"success"} for n in ("combined","Existing CRM and authorization boundary regression")]
  o.verify_ci(r,jobs,sha)
  for change in [{"head_sha":"b"*40},{"conclusion":"failure"},{"head_branch":"main"},{"event":"workflow_dispatch"},{"head_repository":{"full_name":"other/repo"}}]:
   with self.assertRaises(ValueError):o.verify_ci({**r,**change},jobs,sha)
  for j in [jobs[:1],[jobs[0],{**jobs[1],"conclusion":"failure"}]]:
   with self.assertRaises(ValueError):o.verify_ci(r,j,sha)
 def test_infrastructure_evidence_does_not_claim_restore(self):
  m={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"targetPages":"icare-beta-v4-multi"}
  e={**m,"scope":"read-only configuration and rollback target existence; rollback execution not tested","ownerPolicy":"PASS","pagesTarget":"PASS","rollbackTarget":"EXISTS","rollbackDeploymentId":"a"*32,"rollbackExecution":"NOT TESTED","deployment":"NOT EXECUTED","releaseEligible":False}
  o.verify_infrastructure(e,m)
  for change in [{"sourceCommit":"c"*40},{"ownerPolicy":"FAIL"},{"rollbackExecution":"PASS"},{"releaseEligible":True}]:
   with self.assertRaises(ValueError):o.verify_infrastructure({**e,**change},m)
 def test_local_inputs_and_exclusive_journal(self):
  d={"tokens":{n:"abc."+n+".def" for n in ("coachA","coachB","clientA","clientB")},"browser":{"coach":{"email":"test@example.test","password":"fixture"},"client":{"email":"test2@example.test","password":"fixture"},"clientId":"synthetic-a"}}
  self.assertEqual(o.validate_input(d),d)
  with self.assertRaises(ValueError):o.validate_input({**d,"browser":{**d["browser"],"clientId":"real-client"}})
  with tempfile.TemporaryDirectory() as t:
   p=Path(t)/"attempt.json";o.write_private(p,{"status":"ATTEMPTED"})
   with self.assertRaises(FileExistsError):o.write_private(p,{"status":"RETRY"})
if __name__=="__main__":unittest.main()
