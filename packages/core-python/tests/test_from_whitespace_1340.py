import unittest
import re

class TestFromWhitespace(unittest.TestCase):
    def test_from_any_whitespace(self):
        pat = re.compile(r'^\s*FROM\s+', re.IGNORECASE)
        for q in ('FROM docs', 'FROM\tdocs', 'FROM\ndocs', 'from  docs'):
            self.assertIsNotNone(pat.match(q))
        self.assertIsNone(pat.match('FROMAGE'))

if __name__ == '__main__':
    unittest.main()
