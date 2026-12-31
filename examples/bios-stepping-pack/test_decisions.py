# SPDX-License-Identifier: Apache-2.0
import json
from pathlib import Path
import unittest


def decide(row):
    if (row["board"], row["cpu"]) != ("Birch", "Otter"):
        return "hold"
    mins = [
        v
        for rev, step, v in row["support"]
        if (rev, step) == (row["revisionCode"], row["stepping"])
    ]
    order = row["order"]
    current = row.get("installed")
    if (
        len(mins) != 1
        or len(order) != len(set(order))
        or current not in order
        or mins[0] not in order
    ):
        return "hold"
    if current in row["withdrawn"]:
        return "reject"
    return "match" if order.index(current) >= order.index(mins[0]) else "reject"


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
