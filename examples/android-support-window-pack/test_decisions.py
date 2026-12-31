# SPDX-License-Identifier: Apache-2.0
import json
from pathlib import Path
import unittest

from datetime import date
from calendar import monthrange


def decide(row):
    if row["model"] != "Fable-8":
        return "hold"
    matches = [
        p
        for p in row["policies"]
        if (p["region"], p["carrier"]) == (row["region"], row["carrier"])
    ]
    if len(matches) != 1 or row["track"] not in ("os", "security"):
        return "hold"
    p = matches[0]
    start = row.get(p["start"])
    years = p.get(row["track"])
    if not start or years is None:
        return "hold"
    first = date.fromisoformat(start)
    year = first.year + years
    end = date(year, first.month, min(first.day, monthrange(year, first.month)[1]))
    return "match" if first <= date.fromisoformat(row["asOf"]) <= end else "reject"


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
