import importlib.util,unittest
from pathlib import Path
s=importlib.util.spec_from_file_location("batch",Path(__file__).with_name("r12-authorized-live-batch.py"));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Test(unittest.TestCase):
 def test_password_exact(self):
  d={"coach":{"email":"test@example.test","password":"fixture"},"client":{"email":"other@example.test","password":"other"}}
  self.assertEqual(m.saved_password(d,"test@example.test","coach"),"fixture")
  self.assertIsNone(m.saved_password(d,"unknown@example.test","coach"))
  self.assertIsNone(m.saved_password(d,"unknown@example.test","coach",True))
  self.assertEqual(m.saved_password({"coachPassword":"fixture"},"test@example.test","coach",True),"fixture")
  self.assertIsNone(m.saved_password({"coachPassword":"fixture"},"test@example.test","coach"))
 def test_exact_second_pair_role_strings(self):
  d={"coach":"fixture-coach","client":"fixture-client"}
  self.assertEqual(m.saved_password(d,"test@example.test","coach",True),"fixture-coach")
  self.assertEqual(m.saved_password(d,"other@example.test","client",True),"fixture-client")
  self.assertIsNone(m.saved_password(d,"test@example.test","coach"))
  self.assertIsNone(m.saved_password({**d,"other":"fixture"},"test@example.test","coach",True))
  self.assertIsNone(m.saved_password({"coach":"fixture","client":""},"test@example.test","coach",True))
  self.assertIsNone(m.saved_password(d,"test@example.test","admin",True))
 def test_safe_diagnostic(self):
  self.assertEqual(m.safe_gate_diagnostic(b"arbitrary secret\nBLOCKED at synthetic record authorization profile (AssertionError)."),"synthetic record authorization profile (AssertionError)")
  self.assertEqual(m.safe_gate_diagnostic(b"BLOCKED at random-secret (AssertionError)"),"No recognized safe child diagnostic")
 def test_retry(self):
  import tempfile,json
  v={"sourceCommit":m.SOURCE,"candidateRulesSHA256":m.RULES,"archiveSHA256":"a"*64}
  j={**v,"tenants":m.TENANTS,"attempt":"nonce","previousRuleset":"old","deployment":"NOT EXECUTED"}
  r={**v,"attempt":"nonce","previousRuleset":"old","deployment":"NOT EXECUTED","releaseEligible":False,"rulesRestored":True,"registryClean":True,"passedGates":[]}
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder)
   (p/"authorized-live-attempt.HOLD.json").write_text(json.dumps(j))
   (p/"authorized-live-recovery.HOLD.json").write_text(json.dumps(r))
   self.assertEqual(m.verify_retry(p,v),"old")
   (p/"attempt-sync.json").write_text("{}")
   with self.assertRaises(m.Blocked):m.verify_retry(p,v)
 def test_corrected_read_source(self):
  import subprocess,hashlib
  raw=subprocess.check_output(["git","show",m.SOURCE+":proposed-f/multi-coach-review/implementation/r12-live-firebase-read-operator.mjs"])
  out=m.corrected_read_source(raw)
  self.assertNotIn("https://firebase.googleapis.com/v1/projects/",out)
  self.assertEqual(out.count("https://firebaserules.googleapis.com/v1/projects/"),2)
  self.assertEqual(out,raw.decode("utf8").replace("https://firebase.googleapis.com/v1/projects/","https://firebaserules.googleapis.com/v1/projects/",1))
  with self.assertRaises(m.Blocked):m.corrected_read_source(raw+b" ")
 def test_cloud(self):
  self.assertEqual(m.cloud_values({"CLOUDINARY_CLOUD_NAME":"cloud","CLOUDINARY_API_KEY":"1234","CLOUDINARY_API_SECRET":"fixturesecret"}),("cloud","1234","fixturesecret"))
  self.assertIsNone(m.cloud_values({"apiKey":"1234"}))
 def test_evidence(self):
  v={"sourceCommit":m.SOURCE,"candidateRulesSHA256":m.RULES,"archiveSHA256":"a"*64,"previousRulesSHA256":"b"*64}
  manifest={**v,"targetProject":m.PROJECT,"status":"HOLD","releaseEligible":False}
  e={**v,"releaseEligible":False,"suites":[{"status":"PASS","rulesSHA256":m.RULES}]*8}
  p={**v,"selectedSyntheticTenants":m.TENANTS,"verifiedSyntheticAccounts":4,"verifiedSyntheticTenants":2,"registryEmpty":True,"missingPermissions":[],"releaseEligible":False}
  m.valid_evidence(manifest,e,p)
  for bad in [{**p,"selectedSyntheticTenants":["other","other"]},{**p,"missingPermissions":["upload"]},{**p,"candidateRulesSHA256":"x"}]:
   with self.assertRaises(m.Blocked):m.valid_evidence(manifest,e,bad)
if __name__=="__main__":unittest.main()
