import unittest
import re

class TestFloorEmptyFraction(unittest.TestCase):
    def test_trailing_dot_rejected(self):
        pat = re.compile(r'^-?(?:0|[1-9]\d*)(?:\.\d+)?$')
        self.assertIsNone(pat.match('1.'))
        self.assertIsNone(pat.match('0.'))
        self.assertIsNotNone(pat.match('1.0'))
        self.assertIsNotNone(pat.match('1'))

if __name__ == '__main__':
    unittest.main()
