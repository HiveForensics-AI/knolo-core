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

    def valid(span, size):
        return (
            isinstance(span, list)
            and len(span) == 2
            and all(type(x) is int for x in span)
            and 0 <= span[0] < span[1] <= size
        )

    if not valid(row.get("sourceRange"), len(raw)) or not valid(
        row.get("utf8Range"), len(encoded)
    ):
        return "reject"
    start, end = row["sourceRange"]
    a, b = row["utf8Range"]
    try:
        prefix = raw[:start].decode(row["decoder"])
        quote = raw[start:end].decode(row["decoder"])
        target = encoded[a:b].decode("utf-8")
    except UnicodeDecodeError:
        return "reject"
    if prefix.encode() != encoded[:a] or quote != target:
        return "reject"
    return "match" if quote == row["claim"] else "reject"


class ProvenanceTests(unittest.TestCase):
    def test_invalid_offsets(self):
        row = json.loads(
            Path(__file__).with_name("cases.json").read_text(encoding="utf-8")
        )["japanesebytequotescase10"]["record"]
        for field in ("sourceRange", "utf8Range"):
            for span in [
                None,
                [],
                [0],
                [False, 2],
                [-1, 2],
                [1, 1],
                [2, 1],
                [0, 999],
                [1, 2, 3],
            ]:
                with self.subTest(field=field, span=span):
                    self.assertEqual(decide({**row, field: span}), "reject")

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
