"""Local controls for the paired evaluation. No account or model is needed."""

import asyncio
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

from smoke import cases, fixture, report
from trial import bridge, compare, paired, search


class Cases(unittest.TestCase):
    def setUp(self):
        self.label = {"id": "desk", "query": "camera", "excerpt": None}

    def test_require_explicit_expected_absence_and_unique_ids(self):
        for rows in ([], [self.label] * 2, [{"id": "desk", "query": "camera"}],
                     [dict(self.label, excerpt=False)], [dict(self.label, query=" ")]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                cases(rows)

    def test_join_by_example_id_even_when_queries_repeat(self):
        labels = cases([self.label, dict(self.label, id="second")])
        first, second = (item.id for item in labels)
        hit = {"query": "camera", "score": 1, "receiptId": "one"}
        miss = {"query": "camera", "score": 0, "receiptId": "two"}
        before = {first: hit, second: miss}
        after = {second: hit, first: miss}
        changes = paired(labels, before, after)
        self.assertEqual([(row["before"], row["after"]) for row in changes], [(1, 0), (0, 1)])
        with self.assertRaisesRegex(ValueError, "one result"):
            paired(labels, before, {first: miss})
        with self.assertRaisesRegex(ValueError, "Changed question"):
            paired(labels, before, {**after, first: dict(miss, query="cable")})


class Evaluation(unittest.IsolatedAsyncioTestCase):
    async def test_a_tool_error_is_never_counted_as_a_correct_absence(self):
        session = AsyncMock()
        session.call_tool.return_value = SimpleNamespace(isError=True)
        with self.assertRaisesRegex(RuntimeError, "search failed"):
            await search(session, "before", "camera")

    async def test_equal_totals_still_lose_one_answer(self):
        changes = await fixture()
        self.assertTrue(report(changes))
        self.assertEqual(len({rid for row in changes for rid in row["receipts"]}), 8)

    async def test_a_stable_question_and_replay_controls(self):
        labels = cases([{
            "id": "stable", "query": "headphones", "excerpt": "Return the headphones to shelf 56."
        }])
        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp) / "knolo-mcp.json"
            await asyncio.to_thread(bridge, "prepare", config)
            changes = await compare(config, labels)
            self.assertFalse(report(changes))
            before, after = changes[0]["receipts"]
            row = {"mount": "before", "query": "headphones", "receiptId": before,
                   "excerpt": labels[0].outputs["excerpt"]}
            # Use untouched receipts. An incorrect evaluation row must fail separately.
            for rows in ([dict(row, receiptId=after)], [dict(row, query="projector")],
                         [dict(row, excerpt=None)], [row, row]):
                result = await asyncio.to_thread(
                    subprocess.run,
                    ["node", str(Path(__file__).with_name("bridge.mjs")), "check", str(config)],
                    input=json.dumps(rows), capture_output=True, text=True, timeout=30,
                )
                self.assertNotEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
