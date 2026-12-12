"""KAR JSON must reject invalid numeric and Unicode escape syntax."""
import json
import string
import unittest

from knolo.jsoncanon import JsonError, canonicalize, parse_json


class JsonSyntaxTests(unittest.TestCase):
    def test_unicode_escape_requires_four_ascii_hex_digits(self):
        for raw in (r'"\u+041"', r'"\u0x41"', r'"\u 041"', r'"\u-001"', r'"\u１２３４"'):
            with self.subTest(raw=raw), self.assertRaises(JsonError):
                parse_json(raw)

    def test_reject_non_ascii_digits_in_every_numeric_position(self):
        for raw in ('١', '-١', '1١', '1.١', '1e١', '1e+١', '[1,١]'):
            with self.subTest(raw=raw), self.assertRaises(JsonError):
                parse_json(raw)

    def test_ascii_escape_mutations_match_reference_json_parser(self):
        # Keep the first hex digit at 0 so legal escapes are never surrogates,
        # which this project intentionally handles more strictly than json.loads.
        for position in (1, 2, 3):
            for char in string.printable[:95]:
                digits = list("0041")
                digits[position] = char
                raw = '"\\u' + "".join(digits) + '"'
                with self.subTest(position=position, char=char):
                    try:
                        reference = json.loads(raw)
                    except json.JSONDecodeError:
                        with self.assertRaises(JsonError):
                            parse_json(raw)
                    else:
                        self.assertEqual(json.loads(canonicalize(parse_json(raw))), reference)

    def test_valid_unicode_escapes_and_numbers_still_parse(self):
        self.assertEqual(canonicalize(parse_json(r'"\u0041\u00e9\uD83D\uDE00"')), '"Aé😀"')
        for raw, expected in [('0', '0'), ('-1', '-1'), ('1.0', '1'), ('1e2', '100')]:
            with self.subTest(raw=raw):
                self.assertEqual(canonicalize(parse_json(raw)), expected)


if __name__ == '__main__':
    unittest.main()
