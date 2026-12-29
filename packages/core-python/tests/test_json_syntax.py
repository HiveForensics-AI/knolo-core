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

    def test_deeply_nested_json_is_a_json_error_not_recursion_error(self):
        for raw in ("[" * 10_000 + "]" * 10_000, '{"a":' * 5_000 + "1" + "}" * 5_000):
            with self.subTest(raw=raw[:10]), self.assertRaises(JsonError):
                parse_json(raw)

    def test_moderately_nested_json_still_parses(self):
        raw = "[" * 128 + "]" * 128
        self.assertEqual(canonicalize(parse_json(raw)), raw)

    def test_valid_unicode_escapes_and_numbers_still_parse(self):
        self.assertEqual(canonicalize(parse_json(r'"\u0041\u00e9\uD83D\uDE00"')), '"Aé😀"')
        for raw, expected in [('0', '0'), ('-1', '-1'), ('1.0', '1'), ('1e2', '100')]:
            with self.subTest(raw=raw):
                self.assertEqual(canonicalize(parse_json(raw)), expected)


if __name__ == '__main__':
    unittest.main()



def test_kite_certificate_replay_rejects_malformed_escape():
    """A malformed certificate cannot pass replay as its valid equivalent."""
    from pathlib import Path
    from knolo import derive_kite_world, replay_kite_certificate
    from knolo.kite import certificate_json

    fixture = Path(__file__).parent / 'fixtures' / 'kite-public-worlds.json'
    world = json.dumps(json.loads(fixture.read_text(encoding='utf-8'))['cases'][0]['world'])
    certificate = certificate_json(derive_kite_world(world))
    assert replay_kite_certificate(world, certificate).ok
    assert 'knolo-kite-certificate-1' in certificate
    malformed = certificate.replace('knolo-kite-certificate-1', r'\u+06bnolo-kite-certificate-1', 1)
    result = replay_kite_certificate(world, malformed)
    assert not result.ok
    assert result.code == 'KITE_CERTIFICATE_MISMATCH'
