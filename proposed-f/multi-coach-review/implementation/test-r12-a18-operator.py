import importlib.util,unittest,tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("a18",Path(__file__).with_name("r12-a18-operator.py"))
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
class Tests(unittest.TestCase):
 def test_chain_rejects_wrong_sha_jobs_and_artifact(self):
  for s in a.CHECKPOINTS:
   rid,sha,branch,path,names,expected=s
   r={"id":rid,"head_sha":sha,"head_branch":branch,"path":path,"event":"push","head_repository":{"full_name":a.proof.REPO},"status":"completed","conclusion":"success"}
   jobs=[{"name":n,"status":"completed","conclusion":"success"} for n in names]
   artifacts=[{"id":i,"digest":d,"expired":False} for i,d in expected.items()]
   self.assertEqual(a.checkpoint(s,r,jobs,artifacts)["jobs"],len(names))
   for change in [{"head_sha":"wrong"},{"conclusion":"failure"},{"head_branch":"main"},{"event":"workflow_dispatch"}]:
    with self.assertRaises(ValueError):a.checkpoint(s,{**r,**change},jobs,artifacts)
   with self.assertRaises(ValueError):a.checkpoint(s,r,jobs[:-1],artifacts)
   with self.assertRaises(ValueError):a.checkpoint(s,r,jobs,[{**x,"expired":True} for x in artifacts])
 def test_private_diff_and_no_overwrite(self):
  with tempfile.TemporaryDirectory() as t:
   d=Path(t);x=d/"old.rules";y=d/"new.rules";x.write_text("old\n");y.write_text("new\n")
   v=a.private_diff(d,x,y,"delta.diff")
   self.assertEqual(v["addedLines"],1);self.assertEqual(v["removedLines"],1)
   self.assertNotEqual(v["oldSHA256"],v["newSHA256"])
   with self.assertRaises(FileExistsError):a.private_diff(d,x,y,"delta.diff")
 def test_no_substituted_offline_receipt(self):
  with tempfile.TemporaryDirectory() as t:
   f=Path(t)/"offline";f.write_bytes(b"original")
   verify=a.retained_artifact_verifier(f,{"artifactDigest":"verified"})
   self.assertEqual(verify(a.proof.RUN,a.SOURCE,b"original"),{"artifactDigest":"verified"})
   with self.assertRaises(ValueError):verify(a.proof.RUN,a.SOURCE,b"replacement")
   with self.assertRaises(ValueError):verify(a.proof.RUN,"wrong",b"original")
 def test_output_tree_denial(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t)
   with self.assertRaises(ValueError):a.checked_folder(root,root/"private",True)
if __name__=="__main__":unittest.main()
