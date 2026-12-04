import unittest
from r12_live_browser_operator import read_network,headers_for,billing_retry_delay
from r12_layout_snapshot import ROUTES,WIDTHS,EXPECTED_CASES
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
 def test_billing_retry_bounded(self):
  self.assertEqual([billing_retry_delay(None,i) for i in range(3)],[2,4,8])
  self.assertEqual(billing_retry_delay("999",0),30)
  self.assertEqual(billing_retry_delay("10",0),10)
  self.assertEqual(billing_retry_delay("-1",1),4)
 def test_specific_headers_override_wildcard(self):
  h=headers_for("/coach","/*\n  X-Test: base\n/coach\n  X-Test: coach\n/client\n  X-Test: client\n")
  self.assertEqual(h,{"X-Test":"coach"})
 def test_complete_matrix_has_no_missing_routes_or_sizes(self):
  self.assertEqual(set(ROUTES),{"coach","client"})
  self.assertEqual([len(ROUTES[k]) for k in ("coach","client")],[9,9])
  self.assertEqual(WIDTHS,(1440,1280,1024,768,430,390,360))
  self.assertEqual(EXPECTED_CASES,504)
if __name__=="__main__":unittest.main()
