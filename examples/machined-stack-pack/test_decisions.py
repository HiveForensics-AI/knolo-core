# SPDX-License-Identifier: Apache-2.0
import json
from pathlib import Path
import unittest

from decimal import Decimal


def bound(p, side):
    scale = {"mm": 1000, "um": 1}.get(p.get("unit"))
    if scale is None or any(p.get(k) is None for k in ("nominal", "lower", "upper")):
        return None
    n, lo, hi = [Decimal(p[k]) * scale for k in ("nominal", "lower", "upper")]
    if any(v != int(v) for v in [n, lo, hi]) or hi < lo:
        return None
    return int(n) + int(lo if side == "min" else hi)


def clearance(row):
    slot = bound(row["slot"], "min")
    sizes = [bound(p, "max") for p in row["parts"]]
    if slot is None or None in sizes or not sizes:
        return None
    return slot - sum(sizes)


def decide(row):
    gap = clearance(row)
    if gap is None or row.get("minimumUm") is None:
        return "hold"
    return "match" if gap >= row["minimumUm"] else "reject"


class ClearanceTests(unittest.TestCase):
    def test_hand_calculated_gaps(self):
        for case in json.loads(
            Path(__file__).with_name("cases.json").read_text()
        ).values():
            row = case["record"]
            self.assertNotIn("expectedGapUm", row)
            self.assertEqual(clearance(row), case["expectedGapUm"])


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
