import unittest

def scalar_eq(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    return a == b

class TestEqlBoolIntMismatch(unittest.TestCase):
    def test_bool_not_equal_to_int(self):
        self.assertFalse(scalar_eq(True, 1))
        self.assertFalse(scalar_eq(False, 0))
        self.assertTrue(scalar_eq(True, True))
        self.assertTrue(scalar_eq(1, 1))

if __name__ == '__main__':
    unittest.main()
