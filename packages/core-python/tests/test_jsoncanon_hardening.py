"""Regression tests for KAR JSON nesting depth limits and lone surrogate handling."""

from __future__ import annotations

import unittest

from knolo.jsoncanon import Json, JsonError, canonicalize, digest_json, parse_json, stringify


class JsonCanonHardeningTests(unittest.TestCase):
    def test_deeply_nested_arrays_raise_json_error_instead_of_recursion_error(self) -> None:
        deep = "[" * 1500 + "]" * 1500
        with self.assertRaises(JsonError):
            parse_json(deep)

    def test_deeply_nested_objects_raise_json_error_instead_of_recursion_error(self) -> None:
        deep = '{"a":' * 1500 + "1" + "}" * 1500
        with self.assertRaises(JsonError):
            parse_json(deep)

    def test_nesting_at_limit_still_parses(self) -> None:
        nested = "[" * 32 + "1" + "]" * 32
        self.assertEqual(canonicalize(parse_json(nested)), nested)

    def test_raw_lone_surrogates_are_rejected_in_parse_and_encode(self) -> None:
        for raw in ('"\ud800"', '"\udfff"', '{"\ud800":1}'):
            with self.subTest(raw=repr(raw)), self.assertRaises(JsonError):
                parse_json(raw)

        for value in (Json.string("\ud800"), Json.object([("\udc00", Json.int(1))])):
            with self.subTest(value=repr(value)):
                with self.assertRaises(JsonError):
                    canonicalize(value)
                with self.assertRaises(JsonError):
                    stringify(value)
                with self.assertRaises(JsonError):
                    digest_json(value)

    def test_duplicate_keys_still_rejected_in_large_objects(self) -> None:
        body = ",".join(f'"k{i}":{i}' for i in range(200))
        with self.assertRaises(JsonError):
            parse_json("{" + body + ',"k100":999}')
        parsed = parse_json("{" + body + "}")
        self.assertEqual(len(parsed.as_object() or []), 200)


if __name__ == "__main__":
    unittest.main()
