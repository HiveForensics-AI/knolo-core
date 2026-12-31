# SPDX-License-Identifier: Apache-2.0
import json
from pathlib import Path
import unittest

from datetime import date


def decide(row):
    if any(
        row.get(k) is None
        for k in (
            "build",
            "end",
            "installed",
            "plan",
            "catalog",
            "asOf",
            "target",
            "supersedes",
        )
    ):
        return "hold"
    if row["build"] != "Oak7" or date.fromisoformat(row["asOf"]) > date.fromisoformat(
        row["end"]
    ):
        return "reject"
    graph = row["catalog"]
    replacements = row["supersedes"]
    required = set(row["plan"] + row["installed"] + [row["target"]]) | set(replacements)
    for neighbors in [*graph.values(), *replacements.values()]:
        required.update(neighbors)
    if not required.issubset(graph):
        return "hold"
    visiting = set()
    done = set()

    def cyclic(k):
        if k in visiting:
            return True
        if k in done:
            return False
        visiting.add(k)
        if any(cyclic(dep) for dep in graph[k]):
            return True
        visiting.remove(k)
        done.add(k)
        return False

    if any(cyclic(k) for k in graph):
        return "reject"
    covered = set()

    def include(k):
        covered.add(k)
        covered.update(replacements.get(k, []))

    for k in row["installed"]:
        include(k)
    for k in row["plan"]:
        if not covered.issuperset(graph[k]):
            return "reject"
        include(k)
    return "match" if row["target"] in covered else "reject"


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
