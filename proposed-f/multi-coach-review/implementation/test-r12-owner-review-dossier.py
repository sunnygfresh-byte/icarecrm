import hashlib,importlib.util,io,json,tempfile,unittest,zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("final",Path(__file__).with_name("r12-owner-review-dossier.py"))
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
class Tests(unittest.TestCase):
 def test_ci_artifact_must_match_actual_bytes(self):
  source="a"*40;local=b'{"scope":"offline-only"}';buf=io.BytesIO()
  with zipfile.ZipFile(buf,"w") as z:
   z.writestr("r12-offline-evidence.json",local);z.writestr("r12-dependency-audit.json",json.dumps({"metadata":{"vulnerabilities":{"total":0}}}))
  raw=buf.getvalue();meta={"name":"r12-offline-evidence-"+source,"expired":False,"digest":"sha256:"+hashlib.sha256(raw).hexdigest()}
  self.assertTrue(d.op.verify_artifact_bytes(meta,raw,source,local)["auditAvailable"])
  for bad in [{**meta,"expired":True},{**meta,"digest":"sha256:"+"b"*64}]:
   with self.assertRaises(ValueError):d.op.verify_artifact_bytes(bad,raw,source,local)
  with self.assertRaises(ValueError):d.op.verify_artifact_bytes(meta,raw,source,b"changed")
 def test_manual_receipts_require_exact_candidate_and_distinct_attachments(self):
  m={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64}
  with tempfile.TemporaryDirectory() as t:
   folder=Path(t);r={}
   for gate in d.REQUIRED:
    p=folder/(gate+".txt");p.write_text(gate)
    r[gate]={**m,"result":"PASS","evidenceFile":p.name,"evidenceSHA256":hashlib.sha256(p.read_bytes()).hexdigest(),"reviewer":"Operator","reviewedAt":"2026-12-03T00:00:00Z"}
   d.validate_receipts(r,m,folder)
   with self.assertRaises(ValueError):d.validate_receipts({k:v for k,v in r.items() if k!=d.REQUIRED[0]},m,folder)
   first=r[d.REQUIRED[0]];first["archiveSHA256"]="d"*64
   with self.assertRaises(ValueError):d.validate_receipts(r,m,folder)
 def test_plan_is_never_approval(self):
  m={"sourceCommit":"a"*40,"archiveSHA256":"b"*64,"candidateRulesSHA256":"c"*64,"previousRulesSHA256":"d"*64,"designSHA256":"e"*64}
  p=d.plan(m,42,{},dict.fromkeys(d.op.GATES,"f"*64),{},{"rollbackDeploymentId":"a"*32})
  self.assertFalse(p["releaseEligible"]);self.assertEqual(p["ownerApproval"],"NOT REQUESTED");self.assertEqual(p["deployment"],"NOT EXECUTED");self.assertEqual(p["targetPagesBranch"],"synthetic-beta")
if __name__=="__main__":unittest.main()
