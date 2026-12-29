# SPDX-License-Identifier: Apache-2.0
import unittest
from demo import check_identity, known_content, VERSIONS
class TestProjection(unittest.TestCase):
    def setUp(self):
        self.hit = {'imageId':'skills','objectId':'object-a','stateRoot':'pin','kind':'chunk'}
        self.got = {**self.hit,'content':known_content(*VERSIONS['refund-v2'])}
    def test_current(self):
        self.assertEqual(check_identity(self.hit,self.got,'pin'),'refund-v2')
    def test_stale_same_source_path(self):
        self.got['content']=known_content(*VERSIONS['refund-v1'])
        self.assertEqual(check_identity(self.hit,self.got,'pin'),'refund-v1')
    def test_unknown_revision(self):
        self.got['content']+=' changed'
        with self.assertRaisesRegex(ValueError,'Unknown revision'):
            check_identity(self.hit,self.got,'pin')
    def test_mismatched_object(self):
        self.got['objectId']='different'
        with self.assertRaisesRegex(ValueError,'differs'):
            check_identity(self.hit,self.got,'pin')
    def test_wrong_pin(self):
        with self.assertRaisesRegex(ValueError,'Unexpected image'):
            check_identity(self.hit,self.got,'wrong-pin')
if __name__=='__main__':
    unittest.main()
