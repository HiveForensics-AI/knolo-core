"""Run the local Knolo service, then evaluate its rankings without a judge."""

import json
import os
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


def acceptable(baseline, candidate):
    """Require all terms and no loss at the application's read budget."""
    if baseline["k"] != candidate["k"] or baseline["match"] != "all":
        raise ValueError("use the same budget and an all-terms baseline")
    return (
        candidate["match"] == "all"
        and candidate["precision"] >= baseline["precision"]
        and candidate["recall"] >= baseline["recall"]
    )


class RankingTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        # Ragas can create a local UUID even when analytics are off.
        home = cls.enterClassContext(TemporaryDirectory(prefix="knolo-ragas-"))
        cls.enterClassContext(
            patch.dict(
                os.environ,
                HOME=home,
                XDG_DATA_HOME=home,
                HF_HOME=home,
                HF_DATASETS_OFFLINE="1",
                HF_HUB_OFFLINE="1",
                RAGAS_DO_NOT_TRACK="true",
                LANGSMITH_TRACING="false",
                LANGCHAIN_TRACING_V2="false",
            )
        )
        from rank_eval import score_at

        cls.score_at = staticmethod(score_at)
        fixture = Path(__file__).with_name("fixture.mjs")
        cls.runs = json.loads(subprocess.check_output(["node", str(fixture)]))
        cls.gold = cls.runs["gold"]

    async def test_order(self):
        rows = {}
        for name in ("baseline", "shorter", "partial", "empty"):
            rows[name] = [
                await self.score_at(self.gold, self.runs[name], k) for k in (1, 2, 3)
            ]

        def scores(name):
            return [(r["precision"], r["recall"]) for r in rows[name]]

        self.assertEqual(scores("baseline"), [(1, 0.5), (1, 1), (2 / 3, 1)])
        self.assertEqual(scores("shorter"), [(0, 0), (0.5, 0.5), (2 / 3, 1)])
        self.assertEqual(scores("partial"), scores("shorter"))
        self.assertEqual(scores("empty"), [(None, 0)] * 3)
        self.assertEqual(rows["partial"][0]["match"], "partial")
        self.assertEqual(rows["empty"][0]["match"], "none")
        self.assertEqual(rows["baseline"][-1], rows["shorter"][-1])
        decisions = {
            name: [
                acceptable(base, candidate)
                for base, candidate in zip(rows["baseline"], run, strict=True)
            ]
            for name, run in rows.items()
        }
        self.assertEqual(decisions["baseline"], [True, True, True])
        self.assertEqual(decisions["shorter"], [False, False, True])
        self.assertEqual(decisions["partial"], [False] * 3)
        self.assertEqual(decisions["empty"], [False] * 3)
        print(json.dumps(rows, indent=2, allow_nan=False))

    async def test_rejected_inputs(self):
        good = self.runs["baseline"]
        ids = good["retrieved_context_ids"]
        for change in (
            {"imageId": "other"},
            {"stateRoot": "other"},
            {"limit": 1},
            {"retrieved_context_ids": [ids[0], ids[0]]},
            {"retrieved_context_ids": [1, "1"]},
            {"match": "none"},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                await self.score_at(self.gold, {**good, **change}, 1)
        for refs in ([], ids + ids):
            with self.subTest(refs=refs), self.assertRaises(ValueError):
                bad = {**self.gold, "reference_context_ids": refs}
                await self.score_at(bad, good, 1)
        for k in (0, -1, True, 1.5, 4):
            with self.subTest(k=k), self.assertRaises(ValueError):
                await self.score_at(self.gold, good, k)


if __name__ == "__main__":
    unittest.main()
