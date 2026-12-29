import sys
import unittest
from pathlib import Path

from mcp.server.fastmcp import FastMCP

from adapter import GET, read_guard, select, selection

fixture = FastMCP("fixture")
PIN = {"imageId": "manual", "stateRoot": "root"}
RECEIPT = {**PIN, "receiptId": "r1", "planRoot": "plan", "resultRoot": "result"}
READ = {**PIN, "objectId": "p1", "start": 0, "end": 5}


@fixture.tool()
def knolo_verify(imageId: str) -> dict[str, object]:
    return {"results": [{**PIN, "valid": imageId == "manual"}]}


@fixture.tool()
def knolo_search(query: str, imageIds: list[str], limit: int) -> dict[str, object]:
    assert (query, imageIds, limit) == ("hello", ["manual"], 1)
    return {"hits": [{**RECEIPT, **READ, "excerpt": "hello"}], "receipts": [RECEIPT]}


class AdapterTest(unittest.IsolatedAsyncioTestCase):
    async def test_stdio(self):
        server = {"command": sys.executable, "args": [str(Path(__file__).resolve()), "--fixture"]}
        result = await select(server, "manual", "root", "hello")
        self.assertEqual(result, {"read": READ, "receiptId": "r1"})

    def test_reject_inconsistent_results(self):
        data = knolo_search("hello", ["manual"], 1)
        for change in ({"hits": []}, {"receipts": []},
                       {"receipts": [{**RECEIPT, "resultRoot": "other"}]},
                       {"hits": [{**READ, **RECEIPT, "end": 0}]}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                selection({**data, **change}, "manual", "root")
        with self.assertRaises(ValueError):
            selection(data, "manual", "different-root")

    async def test_hook(self):
        guard = read_guard(READ)
        for name, args, decision in (
            (GET, READ, "allow"), ("Bash", READ, "deny"),
            (GET, {**READ, "end": 6}, "deny"), (GET, {**READ, "start": False}, "deny"),
            (GET, {**READ, "objectId": "p2"}, "deny"), (GET, {**READ, "extra": 1}, "deny"),
            (GET, {}, "deny"),
        ):
            with self.subTest(name=name, args=args):
                result = await guard({"tool_name": name, "tool_input": args}, None, {})
                self.assertEqual(result["hookSpecificOutput"]["permissionDecision"], decision)


if __name__ == "__main__":
    if sys.argv[1:] == ["--fixture"]:
        fixture.run(transport="stdio")
    else:
        unittest.main()
