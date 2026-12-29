import unittest

_MISSING = object()

class TestEqlAbsentMetaKey(unittest.TestCase):
    def test_absent_distinct_from_null(self):
        meta = {'a': None}
        self.assertIs(meta.get('b', _MISSING), _MISSING)
        self.assertIsNone(meta.get('a', _MISSING))
        self.assertIsNot(meta.get('a', _MISSING), _MISSING)

if __name__ == '__main__':
    unittest.main()
