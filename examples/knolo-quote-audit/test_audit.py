import asyncio
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from mcp import StdioServerParameters
from openpyxl import load_workbook
from pydantic import ValidationError

from scripts import audit

HERE = Path(__file__).resolve().parent


class Tools:
    def __init__(self, receipt_change=None, read_change=None, denied=False):
        self.receipt_change = receipt_change or {}
        self.read_change = read_change or {}
        self.denied = denied
        self.reads = []

    async def call_tool(self, name, args):
        if name == "knolo_search":
            r = dict(imageId="manual", receiptId="qr_" + "a" * 24, stateRoot="sha256-" + "1" * 64,
                     planRoot="plan", resultRoot="result", match="all")
            hit = dict(r, objectId="object", start=9, end=18, excerpt="CHF 18.50")
            other = dict(r, imageId="other", receiptId="qr_" + "b" * 24, match="none")
            response = dict(version=1, hits=[hit], receipts=[r | self.receipt_change, other])
            return SimpleNamespace(isError=False, structuredContent=response)
        if name != "knolo_get":
            raise AssertionError(name)
        self.reads.append(args)
        response = {**args, "content": "18.50", **self.read_change}
        return SimpleNamespace(isError=self.denied, structuredContent=response)


class ReviewTests(unittest.IsolatedAsyncioTestCase):
    async def test_keeps_receipts_for_other_mounts(self):
        tools = Tools()
        rows, sources = await audit.review(tools, [("A", "cost", "18.50")])
        self.assertEqual(rows, [["A", "EXACT", 1, 1, 2]])
        self.assertEqual(sources[0][-2:], [13, 18])
        self.assertEqual(sources[1][1], "other")
        self.assertIsNone(sources[1][3])
        self.assertEqual(tools.reads[0]["stateRoot"], "sha256-" + "1" * 64)

    async def test_search_alone_is_not_a_quote(self):
        tools = Tools()
        rows, _ = await audit.review(tools, [("A", "cost", "chf 18.50")])
        self.assertEqual(rows[0][1], "REVIEW")
        self.assertFalse(tools.reads)

    async def test_wrong_receipt_stops_before_read(self):
        for change in ({"imageId": "another"}, {"resultRoot": "different"},
                       {"planRoot": "different"}, {"match": "none"}):
            tools = Tools(receipt_change=change)
            with self.subTest(change=change), self.assertRaises(audit.AuditError):
                await audit.review(tools, [("A", "cost", "18.50")])
            self.assertFalse(tools.reads)

    async def test_missing_receipt_is_not_a_no_hits_result(self):
        with self.assertRaises(ValidationError):
            audit.Search.model_validate({"version": 1, "hits": [], "receipts": []})

    async def test_get_must_match_every_field(self):
        for change in ({"stateRoot": "changed"}, {"content": "19.50"}, {"imageId": "other"},
                       {"end": 20}, {"start": 8}, {"objectId": "another"}):
            with self.subTest(change=change), self.assertRaises(audit.AuditError):
                await audit.review(Tools(read_change=change), [("A", "cost", "18.50")])

    async def test_read_denied_cancels_batch(self):
        with self.assertRaises(audit.AuditError):
            await audit.review(Tools(denied=True), [("A", "cost", "X"), ("B", "cost", "18.50")])


class WorkflowTests(unittest.TestCase):
    def test_spreadsheet_and_utf8_offsets_over_real_mcp_stdio(self):
        params = StdioServerParameters(command=sys.executable, args=[str(HERE / "tests/fixture.py")])
        rows = audit.cases(HERE / "demo.csv") + [("=1+1", "location", "Zürich 🧾")]
        results, sources = asyncio.run(audit.run(params, rows))
        self.assertEqual([row[1] for row in results], ["EXACT", "REVIEW", "NO_HITS", "EXACT"])
        self.assertEqual(sources[-1][-2:], [20, 32])
        self.assertEqual(sources[2][5:], ["none", None, None])
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "quote checks.xlsx"
            audit.save(path, results, sources)
            with self.assertRaises(FileExistsError):
                audit.save(path, [], [])
            book = load_workbook(path)
            self.assertEqual(book["Review"]["A5"].value, "=1+1")
            self.assertEqual(book["Review"]["A5"].data_type, "s")
            self.assertEqual(book["Sources"]["A5"].data_type, "s")
            for sheet in book:
                for row in sheet.values:
                    for value in row:
                        self.assertNotIn("Zürich", str(value))
            book.close()

    def test_empty_duplicate_and_invalid_rows_fail_before_search(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "quotes.csv"
            for data in ("wrong", "id,query,quote\n", "id,query,quote\nA,cost, \n",
                         "id,query,quote\nA,cost,10\nA,cost,20\n",
                         "id,query,quote\n" + "".join(f"{i},cost,42\n" for i in range(101))):
                path.write_text(data, encoding="utf-8")
                with self.subTest(data=data[:35]), self.assertRaises(audit.AuditError):
                    audit.cases(path)


if __name__ == "__main__":
    unittest.main()
