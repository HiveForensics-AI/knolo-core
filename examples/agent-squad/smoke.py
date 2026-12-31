"""Exercise the real SDK handoff and local MCP server without a model."""

import asyncio
import json
import shutil
import subprocess
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from agent_squad.agents import Agent, AgentOptions, CapturedToolResult
from agent_squad.agents.grounded_agent import Grounding
from agent_squad.tools import MCPServerConfig, MCPToolProvider
from agent_squad.utils import AgentToolCallbacks
from inventory import LIMIT, Inventory, compare_kit, message

HERE = Path(__file__).resolve().parent
SERVER = HERE.parents[1] / "packages/mcp/bin/knolo-mcp.mjs"
UNRESOLVED = {
    "IBIS20": ("missing source", 1),
    "LARK08": ("different revisions", 2),
    "WREN33": ("multiple records", 3),
    "NONE99": ("missing source", 0),
}
KITS = ("ROOK17", "TERN41", *UNRESOLVED)


class Capture(AgentToolCallbacks):
    def __init__(self):
        self.records = []

    async def on_tool_end(self, tool_name, payload_input, output, *args, **kwargs):
        self.records.append(CapturedToolResult(name=tool_name, result=output))


class Echo(Agent):
    """Expose exactly what a presenter would receive, without calling a model."""

    def __init__(self):
        super().__init__(AgentOptions(name="Display", description="Echo the handoff"))

    def set_system_prompt(self, prompt):
        self.prompt = prompt

    async def process_request(
        self, input_text, user_id, session_id, chat_history, additional_params=None
    ):
        self.history = chat_history
        return message([{"text": input_text}])


async def collect():
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js must be on PATH")
    with tempfile.TemporaryDirectory(prefix="Knolo kit 棋 ") as folder:
        subprocess.run([node, HERE / "prepare.mjs", folder], check=True)
        config = Path(folder) / "config.json"
        pins = {m["id"]: m for m in json.loads(config.read_text("utf-8"))["mounts"]}
        server = MCPServerConfig(
            type="stdio", command=node, args=[str(SERVER), "--config", str(config)]
        )
        capture = Capture()
        tools = await MCPToolProvider.create([server], callbacks=capture)
        turns = {}
        try:
            for kit in KITS:
                capture.records = []
                presenter = Echo()
                reply = await compare_kit(kit, tools, presenter)
                if tools.callbacks is not capture or presenter.history:
                    raise AssertionError("callback or history carried across turns")
                turns[kit] = (capture.records, reply.content[0]["text"])
        finally:
            await tools.disconnect()
        return pins, turns


def data(record):
    return record.result.structured_content


class Smoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pins, cls.turns = asyncio.run(collect())

    def setUp(self):
        # Fault cases edit copies of real captures after the server exits.
        self.records = deepcopy(self.turns["ROOK17"][0])
        self.search = data(self.records[1])

    def report(self, kit="ROOK17"):
        return json.loads(Inventory(kit).curate(self.records))

    def test_six_handoffs(self):
        for kit, (records, text) in self.turns.items():
            with self.subTest(kit=kit):
                feed = Inventory(kit).curate(records)
                report = json.loads(feed)
                self.assertEqual(text, Grounding.presenter_message(kit, feed))
                for hidden in ("Unreviewed draft", "shelf memo", "SPARE9"):
                    self.assertNotIn(hidden, text)
                self.assertEqual(report["kit"], kit)
                if kit == "ROOK17":
                    self.assertEqual(len(records), 5)  # verify, search, three reads
                    self.assertEqual(report["status"], "mismatch")
                    self.assertEqual(report["delta"], {"amber": -1, "blue": 1})
                    for name, src in report["sources"].items():
                        print(name, src["receiptId"], src["objectId"])
                elif kit == "TERN41":
                    self.assertEqual(report["status"], "match")
                    self.assertEqual(report["delta"], {})
                else:
                    self.assertEqual(report["status"], "unknown")
                    self.assertNotIn("sources", report)
                    reason, count = UNRESOLVED[kit]
                    self.assertEqual(report["reason"], reason)
                    self.assertEqual(len(data(records[1])["hits"]), count)
                    self.assertEqual(
                        [r.name for r in records[2:]], ["knolo_get"] * count
                    )
                print(kit, report["status"], report.get("delta", report.get("reason")))

    def test_sources_are_bound_by_identity_not_position(self):
        baseline = self.report()
        for name in ("hits", "receipts"):
            self.search[name].reverse()
            self.assertEqual(self.report(), baseline)
            self.search[name].reverse()
        self.records[2:] = reversed(self.records[2:])
        self.assertEqual(self.report(), baseline)
        sources = baseline["sources"]
        self.assertEqual(set(sources), {"checklist", "count"})
        self.assertNotEqual(
            sources["count"]["receiptId"], sources["checklist"]["receiptId"]
        )
        for name, src in sources.items():
            self.assertEqual(src["imageId"], name)
            self.assertEqual(src["stateRoot"], self.pins[name]["stateRoot"])
            receipt = next(r for r in self.search["receipts"] if r["imageId"] == name)
            self.assertEqual(src["receiptId"], receipt["receiptId"])
            self.assertTrue(
                any(data(r)["objectId"] == src["objectId"] for r in self.records[2:])
            )

    def test_another_query_on_the_same_mount_is_not_a_substitute(self):
        other = data(self.turns["TERN41"][0][1])
        self.search["receipts"] = other["receipts"]
        self.assertEqual(self.report()["status"], "unknown")

    def test_same_text_on_another_mount_cannot_fill_a_missing_read(self):
        self.records = deepcopy(self.turns["TERN41"][0])
        first, second = map(data, self.records[2:])
        self.assertEqual(first["content"], second["content"])
        self.assertNotEqual(first["imageId"], second["imageId"])
        self.records.pop()
        self.assertEqual(self.report("TERN41")["status"], "unknown")

    def test_skipped_conflicting_hit_cannot_turn_a_hold_into_a_match(self):
        self.records = deepcopy(self.turns["WREN33"][0])
        counts = [data(r) for r in self.records[2:] if data(r)["imageId"] == "count"]
        by_blue = {json.loads(r["content"])["pieces"]["blue"]: r for r in counts}
        self.assertEqual(set(by_blue), {2, 3})
        # The text sent to the gatherer led to both reads. Drop just the
        # conflicting hit from the structured result seen by the curator.
        search = data(self.records[1])
        search["hits"] = [
            h
            for h in search["hits"]
            if not (h["imageId"] == "count" and h["objectId"] == by_blue[2]["objectId"])
        ]
        self.assertEqual(len(search["hits"]), 2)
        self.assertEqual(self.report("WREN33")["status"], "unknown")

    def test_one_unverified_mount(self):
        data(self.records[0])["results"][0]["valid"] = False
        self.assertEqual(self.report()["status"], "unknown")

    def test_full_page_could_hide_another_count(self):
        self.search["hits"] = [self.search["hits"][0]] * LIMIT
        self.assertEqual(self.report()["reason"], "result limit reached")

    def test_absence_is_not_zero(self):
        self.records = deepcopy(self.turns["TERN41"][0])
        read = next(data(r) for r in self.records[2:] if data(r)["imageId"] == "count")
        obj = json.loads(read["content"])
        self.assertEqual(obj["pieces"].pop("blue"), 0)
        read["content"] = json.dumps(obj)
        self.assertEqual(self.report("TERN41")["reason"], "unreported part")


if __name__ == "__main__":
    unittest.main()
