# SPDX-License-Identifier: Apache-2.0
"""Offline integration tests. All images, rules and workloads are synthetic."""

import json
import os
from pathlib import Path
import re
from shutil import which
import subprocess
import tempfile
import unittest

from pinned import TOOLS, Refused, call, read_rule

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
from huggingface_hub import Agent

HERE = Path(__file__).resolve().parent
CLI = HERE.parents[1] / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"
NODE = which("node")
MODEL = "Qwen/Qwen2.5-7B-Instruct"  # Agent requires a model ID. No inference.


def fixture(command, path, row=None):
    result = subprocess.run(
        [NODE, HERE / "fixture.mjs", command, path],
        capture_output=True,
        input=json.dumps(row) if row is not None else None,
        encoding="utf-8",
        timeout=30,
    )
    if result.returncode:
        raise Refused(result.stderr.strip() or f"fixture {command} failed")


def server(config, allowed=TOOLS):
    return {
        "type": "stdio",
        "command": NODE,
        "args": [str(CLI), "--config", str(config)],
        "cwd": str(HERE),
        "env": {},
        "allowed_tools": list(allowed),
    }


def schedules(config, row):
    # Replay after the host has shut down and before using any rule text.
    fixture("replay", config, row)
    rule = re.fullmatch(r"headroom\n预留空间 ([0-9]+) GiB", row["content"])
    if rule is None:
        raise Refused("unknown storage rule")
    limit = 12 - int(rule[1])
    jobs = {"A": (5, 3), "B": (8, 1)}  # peak, retained, in GiB
    feasible = []
    for order in ("AB", "BA"):
        first, second = (jobs[key] for key in order)
        if max(first[0], first[1] + second[0]) <= limit:
            feasible.append(order)
    return feasible


class TinyAgentsSmoke(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        if not NODE:
            raise RuntimeError("Node.js must be on PATH")
        folder = tempfile.TemporaryDirectory(prefix="Knolo 本地 ")
        cls.addClassCleanup(folder.cleanup)
        root = Path(folder.name).resolve()
        fixture("prepare", root)
        cls.config = {key: root / f"{key}.json" for key in ("old", "current", "both")}
        cls.pins = {
            key: json.loads(path.read_text(encoding="utf-8"))["mounts"][0]
            for key, path in cls.config.items()
        }

    async def test_two_mounts_one_server(self):
        config = self.config["both"]
        current = self.pins["current"]
        async with Agent(model=MODEL, servers=[server(config)]) as agent:
            await agent.load_tools()
            names = [t.function.name for t in agent.available_tools]
            self.assertCountEqual(names, TOOLS)
            archive = await read_rule(agent, self.pins["both"])
            live = await read_rule(agent, current)
            with self.assertRaisesRegex(Refused, "pin check"):
                await read_rule(agent, {**current, "sha256": "0" * 64})
            stale = await agent.sessions["knolo_get"].call_tool(
                "knolo_get",
                {
                    "imageId": "storage",
                    "objectId": live["objectId"],
                    "stateRoot": archive["stateRoot"],
                },
            )
            self.assertTrue(stale.isError)
            self.assertIn("STATE_ROOT_MISMATCH", stale.content[0].text)
        self.assertEqual(schedules(config, archive), ["AB", "BA"])
        self.assertEqual(schedules(config, live), ["BA"])
        with self.assertRaisesRegex(Refused, "receipt from another mount"):
            schedules(config, {**live, "receiptId": archive["receiptId"]})
        with self.assertRaisesRegex(Refused, "content differs"):
            schedules(config, {**live, "content": archive["content"]})

        # Keep the relevant fields intact. Only full receipt verification catches this.
        audit = Path(json.loads(config.read_text(encoding="utf-8"))["auditDir"])
        receipt = audit / f"{live['receiptId']}.json"
        record = json.loads(receipt.read_text(encoding="utf-8"))
        record["recordDigest"] = "0" * 64
        receipt.write_text(json.dumps(record), encoding="utf-8")
        with self.assertRaisesRegex(Refused, "digest mismatch"):
            schedules(config, live)

    async def test_first_registration_wins_even_with_the_same_image_id(self):
        for first, second in (("old", "current"), ("current", "old")):
            servers = [server(self.config[key]) for key in (first, second)]
            async with Agent(model=MODEL, servers=servers) as agent:
                await agent.load_tools()
                result = await call(agent, "knolo_verify", imageId="storage")
                (winner,) = result["results"]
                self.assertTrue(winner["valid"])
                self.assertEqual(winner["stateRoot"], self.pins[first]["stateRoot"])
                with self.assertRaisesRegex(Refused, "unexpected mount version"):
                    await read_rule(agent, self.pins[second])

    async def test_partial_routes_do_not_compose(self):
        three = server(self.config["current"], TOOLS[:-1])
        async with Agent(model=MODEL, servers=[three]) as agent:
            await agent.load_tools()
            self.assertNotIn("knolo_get", agent.sessions)
            with self.assertRaisesRegex(Refused, "missing or split"):
                await read_rule(agent, self.pins["current"])
            await agent.add_mcp_server(**server(self.config["old"], ["knolo_get"]))
            self.assertCountEqual(agent.sessions, TOOLS)
            with self.assertRaisesRegex(Refused, "missing or split"):
                await read_rule(agent, self.pins["current"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
