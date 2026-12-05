import base64,importlib.util,json,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("a19",Path(__file__).with_name("r12-a19-master.py"))
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
def jwt(**changes):
 c={"sub":"synthetic-a","aud":a.PROJECT,"iss":"https://securetoken.google.com/"+a.PROJECT,"email_verified":True,"exp":1600,"auth_time":900}
 c.update(changes)
 return "test."+base64.urlsafe_b64encode(json.dumps(c).encode()).decode().rstrip("=")+".test"
class Tests(unittest.TestCase):
 def test_synthetic_token_claims_fail_closed(self):
  self.assertEqual(a.claims(jwt(),1000),"synthetic-a")
  for change in [{"sub":"real-user"},{"aud":"other"},{"email_verified":False},{"exp":1100},{"auth_time":1001}]:
   with self.assertRaises(ValueError):a.claims(jwt(**change),1000)
 def test_two_isolated_tenants(self):
  actors={n:{"uid":"synthetic-"+n,"tenant":"synthetic-"+n[-1],"role":"coach" if n.startswith("coach") else "client",**({"cid":"synthetic-client-"+n[-1]} if n.startswith("client") else {})} for n in a.ROLES}
  a.validate_actors(actors)
  with self.assertRaises(ValueError):a.validate_actors({**actors,"clientB":{**actors["clientB"],"tenant":"synthetic-A"}})
  with self.assertRaises(ValueError):a.validate_actors({**actors,"coachA":{**actors["coachA"],"uid":"real-user"}})
 def test_no_provider_request_on_unapproved_host(self):
  with self.assertRaises(ValueError):a.request_json("https://example.org/")
 def test_signin_returned_uid_must_match(self):
  with patch.object(a,"request_json",return_value={"idToken":jwt(exp=4102444800),"localId":"synthetic-other"}):
   with self.assertRaises(ValueError):a.signin("AIza"+"a"*30,"test@example.test","test")
 def test_a18_checkpoint_exact(self):
  s=a.A18_SPEC;rid,sha,branch,path,names,expected=s
  r={"id":rid,"head_sha":sha,"head_branch":branch,"path":path,"event":"push","head_repository":{"full_name":a.a18.proof.REPO},"status":"completed","conclusion":"success"}
  jobs=[{"name":n,"status":"completed","conclusion":"success"} for n in names]
  artifacts=[{"id":i,"digest":d,"expired":False} for i,d in expected.items()]
  self.assertEqual(a.a18.checkpoint(s,r,jobs,artifacts)["jobs"],2)
  with self.assertRaises(ValueError):a.a18.checkpoint(s,r,jobs,[{**artifacts[0],"digest":"wrong"}])
if __name__=="__main__":unittest.main()
