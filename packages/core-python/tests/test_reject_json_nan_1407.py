import unittest
import json

def _reject_constant(c):
    raise ValueError(f'Invalid JSON constant: {c}')

class TestRejectJsonNan(unittest.TestCase):
    def test_nan_and_infinity_rejected(self):
        for raw in ('{"x": NaN}', '{"x": Infinity}', '{"x": -Infinity}'):
            with self.assertRaises(ValueError):
                json.loads(raw, parse_constant=_reject_constant)
        self.assertEqual(json.loads('{"x": 1}', parse_constant=_reject_constant), {'x': 1})

if __name__ == '__main__':
    unittest.main()
