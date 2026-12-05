import importlib.util,unittest,tempfile,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location("op",Path(__file__).with_name("r12-a17-local-preflight.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class Tests(unittest.TestCase):
 def test_rules_mismatch_cannot_be_treated_as_match(self):
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp);(f/"active-live.rules").write_bytes(b"other");(f/"reconstructed-offline.rules").write_bytes(b"offline")
   e={"scope":"read-only authorized Firebase rules and billing; no provider writes","projectId":"icare-beta-v4","activeRulesSHA256":p.sha(f/"active-live.rules"),"reconstructedOfflineRulesSHA256":p.sha(f/"reconstructed-offline.rules"),"expectedPreviousRulesSHA256":p.EXPECTED_PREVIOUS,"previousPinMatch":False,"billingEnabled":False,"activeRulesStable":True,"releaseEligible":False,"deployment":"NOT EXECUTED"}
   self.assertFalse(p.check_live_rules(f,e))
   for change in [{"previousPinMatch":True},{"activeRulesSHA256":"0"*64},{"releaseEligible":True},{"activeRulesStable":False},{"billingEnabled":True},{"projectId":"other"}]:
    with self.assertRaises(ValueError):p.check_live_rules(f,{**e,**change})
 def test_no_overwrite_private_evidence(self):
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/"report.json";p.write(f,{"status":"HOLD"})
   with self.assertRaises(FileExistsError):p.write(f,{"status":"PASS"})
if __name__=="__main__":unittest.main()
