import unittest
from r12_live_browser_operator import read_network,headers_for
class GuardTests(unittest.TestCase):
 def test_allow_only_read_stream_and_auth(self):
  self.assertTrue(read_network("https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel","POST"))
  self.assertTrue(read_network("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword","POST"))
  for url,method in [
   ("https://firestore.googleapis.com/google.firestore.v1.Firestore/Write/channel","POST"),
   ("https://firestore.googleapis.com/v1/projects/icare-beta-v4/databases/(default)/documents:commit","POST"),
   ("https://identitytoolkit.googleapis.com/v1/accounts:update","POST"),
   ("https://firestore.googleapis.com/v1/projects/other/databases/(default)/documents/x","GET"),
   ("https://example.org/","GET")]:
   self.assertFalse(read_network(url,method))
 def test_specific_headers_override_wildcard(self):
  h=headers_for("/coach","/*\n  X-Test: base\n/coach\n  X-Test: coach\n/client\n  X-Test: client\n")
  self.assertEqual(h,{"X-Test":"coach"})
if __name__=="__main__":unittest.main()
