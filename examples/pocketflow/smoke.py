"""Run from a built checkout. No model, key, network or user config."""

import asyncio
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from flow import ROOT, connect, replay
from pocketflow import AsyncFlow, Node


class Route(Node):
    """A downstream node can consume a reference without receiving an excerpt."""

    def __init__(self, name):
        super().__init__()
        self.name = name

    def post(self, shared, prep_res, exec_res):
        return self.name


class Smoke(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory(prefix="pocket flow ")
        self.addCleanup(scratch.cleanup)
        fixture = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
        self.config = Path(
            subprocess.check_output(
                ["node", fixture, scratch.name],
                text=True,
                timeout=15,
            ).strip()
        )
        self.settings = json.loads(self.config.read_text(encoding="utf-8"))
        self.mount = self.settings["mounts"][0]

    async def test_reused_store_and_conditional_routes(self):
        async with connect(self.config) as flow:
            flow - "cite" >> Route("handoff")
            flow - "clarify" >> Route("ask")
            flow - "no_match" >> Route("stop")
            app = AsyncFlow(start=flow)
            shared = {"query": "  enterprise   refunds "}
            self.assertEqual(await app.run_async(shared), "handoff")
            self.assertEqual(set(shared), {"query", "citation"})
            citation = shared["citation"]
            self.assertEqual(
                citation["proof"]["pack"]["stateRoot"], self.mount["stateRoot"]
            )
            self.assertEqual(
                citation["proof"]["pack"]["byteSha256"], self.mount["sha256"]
            )
            self.assertEqual(citation["span"]["start"], 0)
            self.assertEqual(citation["span"]["end"], 55)
            self.assertEqual(
                citation["span"]["objectId"],
                "sha256-5f7292b33ab6b0649b686cc61f9e206fac57ef55377192d985564c52c46a57fb",
            )
            self.assertNotIn("30 days", json.dumps(citation))
            for query, route in [
                ("enterprise zzunlisted", "ask"),  # single partial match
                ("available", "ask"),  # two full matches
                ("zzunlisted", "stop"),
            ]:
                with self.subTest(query=query):
                    shared.update(query=query, citation=citation)
                    self.assertEqual(await app.run_async(shared), route)
                    self.assertEqual(shared, {"query": query})

    async def test_wrong_query_or_pin(self):
        async with connect(self.config) as flow:
            shared = {"query": "annual"}
            self.assertEqual(await flow.run_async(shared), "cite")
        receipt_id = shared["citation"]["receiptId"]
        with self.assertRaises(ValueError):
            await asyncio.to_thread(
                replay, self.config, self.mount, "monthly", receipt_id
            )
        with self.assertRaises(ValueError):
            await asyncio.to_thread(
                replay,
                self.config,
                dict(self.mount, sha256="0" * 64),
                "annual",
                receipt_id,
            )

    async def test_audit_write_failure_clears_previous_reference(self):
        blocked = dict(self.settings, auditDir=str(self.config / "blocked"))
        self.config.write_text(json.dumps(blocked), encoding="utf-8")
        shared = {"query": "annual", "citation": {"old": True}}
        async with connect(self.config) as flow:
            with self.assertRaisesRegex(RuntimeError, "Knolo search failed"):
                await flow.run_async(shared)
            self.assertEqual(shared, {"query": "annual"})

    async def test_replay_needs_both_candidates(self):
        # A server cap of one would make "available" look unambiguous.
        capped = dict(self.settings, maxHits=1)
        self.config.write_text(json.dumps(capped), encoding="utf-8")
        shared = {"query": "available", "citation": {"old": True}}
        async with connect(self.config) as flow:
            with self.assertRaisesRegex(ValueError, "Receipt does not match"):
                await flow.run_async(shared)
        self.assertEqual(shared, {"query": "available"})

    async def test_pack_changed_after_search(self):
        async with connect(self.config) as flow:
            shared = {"query": "monthly"}
            self.assertEqual(await flow.run_async(shared), "cite")
        receipt_id = shared["citation"]["receiptId"]
        image = Path(self.mount["path"])
        data = bytearray(image.read_bytes())
        data[-1] ^= 1
        image.write_bytes(data)
        with self.assertRaises(subprocess.CalledProcessError):
            await asyncio.to_thread(
                replay, self.config, self.mount, "monthly", receipt_id
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
