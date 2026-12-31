# SPDX-License-Identifier: Apache-2.0
import json
from pathlib import Path
import unittest

from hashlib import sha256
import unicodedata


def decide(row):
    raw = bytes.fromhex(row["hex"])
    if sha256(raw).hexdigest() != row["sha256"]:
        return "reject"
    if not row["decoder"]:
        return "hold"
    try:
        text = raw.decode(row["decoder"], errors="strict")
    except UnicodeDecodeError:
        if row["utf8Hex"] is not None or row["utf8Range"] is not None:
            raise ValueError("invalid byte conversion")
        return "reject"
    encoded = text.encode("utf-8")
    if encoded.hex() != row["utf8Hex"]:
        return "reject"
    start, end = row["sourceRange"]
    a, b = row["utf8Range"]
    if not (0 <= start < end <= len(raw) and 0 <= a < b <= len(encoded)):
        return "reject"
    quote = raw[start:end].decode(row["decoder"])
    if (
        raw[:start].decode(row["decoder"]).encode() != encoded[:a]
        or quote.encode() != encoded[a:b]
    ):
        return "reject"
    return "match" if quote == row["claim"] else "reject"


class ProvenanceTests(unittest.TestCase):
    def test_normalization_is_not_exact(self):
        for form, x, y in [("NFC", "ガ", "ガ"), ("NFKC", "ｶﾞ", "ガ")]:
            self.assertNotEqual(x, y)
            self.assertEqual(unicodedata.normalize(form, x), y)

    def test_distinct_readings(self):
        raw = bytes.fromhex("8160")
        self.assertNotEqual(raw.decode("cp932"), raw.decode("shift_jis"))


class DecisionTests(unittest.TestCase):
    def test_records(self):
        cases = json.loads(
            Path(__file__).with_name("cases.json").read_text(encoding="utf-8")
        )
        self.assertEqual(
            {c["expected"] for c in cases.values()}, {"match", "reject", "hold"}
        )
        for key, case in cases.items():
            with self.subTest(key=key):
                result = decide(case["record"])
                self.assertEqual(result, case["expected"])
                print(key, case["record"]["scenario"], result)


if __name__ == "__main__":
    unittest.main()
