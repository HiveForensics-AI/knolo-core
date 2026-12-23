import unittest

def is_valid_avg(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)

class TestAvgBoolRejected(unittest.TestCase):
    def test_bool_avg_rejected(self):
        self.assertFalse(is_valid_avg(True))
        self.assertFalse(is_valid_avg(False))
        self.assertTrue(is_valid_avg(1.5))
        self.assertTrue(is_valid_avg(1))

if __name__ == '__main__':
    unittest.main()
