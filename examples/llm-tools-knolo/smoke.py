"""Exercise the installed LLM plugin against real, disposable Knolo images."""

import asyncio
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import llm

HERE = Path(__file__).resolve().parent


class Dispatcher(llm.Model):
    """Only the model is scripted. LLM dispatches both tool calls itself."""

    model_id = "offline-dispatcher"
    supports_tools = True

    def execute(self, prompt, stream, response, conversation):
        if not prompt.tool_results:
            response.add_tool_call(
                llm.ToolCall("Knolo_search", {"query": "pickup cutoff"})
            )
            return
        result = prompt.tool_results[0]
        if result.name == "Knolo_search":
            hits = json.loads(result.output)["hits"]
            ref = next(hit["ref"] for hit in hits if hit["imageId"] == "courier")
            response.add_tool_call(llm.ToolCall("Knolo_read", {"ref": ref}))
            return
        yield result.output


class ReaderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        path = subprocess.check_output(
            ["node", str(HERE / "fixture.mjs"), temp], encoding="utf-8"
        )
        self.path = Path(path.strip())
        self.config = json.loads(self.path.read_text(encoding="utf-8"))
        self.audit = Path(self.config["auditDir"])
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "KNOLO_MCP_CONFIG": str(self.path),
                    "KNOLO_LLM_BRIDGE": str(HERE / "bridge.mjs"),
                },
            )
        )
        self.reader = llm.get_tools()["Knolo"]()

    def save(self):
        self.path.write_text(json.dumps(self.config), encoding="utf-8")

    def check_receipt(self, evidence):
        path = self.audit / (evidence["receiptId"] + ".json")
        receipt = json.loads(path.read_text(encoding="utf-8"))
        for key in ("receiptId", "imageId", "stateRoot", "match"):
            self.assertEqual(receipt[key], evidence[key])
        span = {k: evidence[k] for k in ("objectId", "start", "end")}
        self.assertIn(span, receipt["returned"])
        self.assertEqual(len(evidence["content"].encode()), span["end"] - span["start"])
        return path

    def test_llm_tool_loop(self):
        calls = []
        chain = Dispatcher().chain(
            "When does courier pickup close?",
            tools=[self.reader],
            after_call=lambda tool, call, result: calls.append(result),
        )
        evidence = json.loads(chain.text())
        self.assertEqual([r.name for r in calls], ["Knolo_search", "Knolo_read"])
        self.assertIn("Knolo_read", json.loads(calls[0].output)["next"])
        self.assertNotIn("16:30", calls[0].output)
        self.assertNotIn("18:00", calls[0].output)
        self.assertEqual(evidence["imageId"], "courier")
        self.assertIn("16:30 Reykjavík", evidence["content"])
        self.check_receipt(evidence)

    async def test_identical_object_different_receipts(self):
        hits = (await self.reader.search("violet"))["hits"]
        self.assertEqual(len(hits), 2)
        for choice in hits:
            self.assertEqual(set(choice), {"ref", "imageId", "match"})
            self.assertTrue(choice["ref"].startswith(choice["imageId"] + ":"))
        # An intervening search must not reassign existing references.
        self.assertEqual(await self.reader.search("midnight"), {"hits": []})
        a, b = await asyncio.gather(
            *(self.reader.read(hit["ref"]) for hit in reversed(hits))
        )
        self.assertEqual(a["objectId"], b["objectId"])
        self.assertNotEqual(a["stateRoot"], b["stateRoot"])
        self.assertNotEqual(self.check_receipt(a), self.check_receipt(b))
        self.assertEqual([a["imageId"], b["imageId"]], ["courier", "counter"])

    async def test_zero_hit_first_mount_and_changed_receipt(self):
        (hit,) = (await self.reader.search("Reykjavík"))["hits"]
        evidence = await self.reader.read(hit["ref"])
        self.assertEqual(evidence["imageId"], "courier")
        receipt = self.check_receipt(evidence)
        data = json.loads(receipt.read_text(encoding="utf-8"))
        data["query"] = "another query"
        receipt.write_text(json.dumps(data), encoding="utf-8")
        self.assertEqual(await self.reader.read(hit["ref"]), {"error": "IMAGE_INVALID"})
        receipt.unlink()
        self.assertEqual(await self.reader.read(hit["ref"]), {"error": "NOT_FOUND"})

    async def test_replaced_image_with_identical_label(self):
        hits = (await self.reader.search("violet"))["hits"]
        first, second = self.config["mounts"]
        self.config["mounts"][1] = dict(first, id=second["id"])
        self.save()
        result = await self.reader.read(hits[1]["ref"])
        self.assertEqual(result, {"error": "STATE_ROOT_MISMATCH"})

    async def test_access_revoked_after_search(self):
        (hit,) = (await self.reader.search("courier"))["hits"]
        self.config["mounts"][1]["agents"] = ["another-agent"]
        self.save()
        self.assertEqual(await self.reader.read(hit["ref"]), {"error": "ACCESS_DENIED"})

    async def test_smaller_excerpt_budget(self):
        (hit,) = (await self.reader.search("courier"))["hits"]
        self.config["maxExcerptBytes"] = 12
        self.save()
        result = await self.reader.read(hit["ref"])
        self.assertIn("range changed", result["error"])
        self.assertNotIn("content", result)

    async def test_wrong_receipt_for_the_same_object(self):
        a, b = (await self.reader.search("violet"))["hits"]
        left = await self.reader.read(a["ref"])
        right = await self.reader.read(b["ref"])
        self.assertEqual(left["objectId"], right["objectId"])
        await self.reject_pair(left, right)

    async def test_wrong_receipt_for_the_same_image_and_object(self):
        self.config["maxExcerptBytes"] = 12
        self.save()
        (a,) = (await self.reader.search("courier"))["hits"]
        short = await self.reader.read(a["ref"])
        del self.config["maxExcerptBytes"]
        self.save()
        (b,) = (await self.reader.search("courier"))["hits"]
        full = await self.reader.read(b["ref"])
        self.assertEqual(short["objectId"], full["objectId"])
        self.assertLess(short["end"], full["end"])
        self.assertEqual(await self.reader.read(a["ref"]), short)
        await self.reject_pair(short, full)

    async def reject_pair(self, left, right):
        # Exercise the bridge boundary directly. Both receipts are valid.
        wrong = dict(left, receiptId=right["receiptId"])
        raw = await asyncio.to_thread(
            subprocess.check_output,
            ["node", str(HERE / "bridge.mjs"), str(self.path)],
            input=json.dumps({"action": "read", "hit": wrong}),
            encoding="utf-8",
        )
        self.assertEqual(
            json.loads(raw), {"error": "Receipt does not cover the selected hit."}
        )

    async def test_interleaved_queries(self):
        a, b = await asyncio.gather(
            self.reader.search("courier"), self.reader.search("counter")
        )
        first, second = a["hits"][0], b["hits"][0]
        second_read, first_read = await asyncio.gather(
            self.reader.read(second["ref"]), self.reader.read(first["ref"])
        )
        self.assertIn("18:00", second_read["content"])
        self.assertIn("16:30", first_read["content"])
        self.check_receipt(first_read)
        self.check_receipt(second_read)

    async def test_scope_belongs_to_the_operator(self):
        cls = llm.get_tools()["Knolo"]
        with self.assertRaises(ValueError):
            cls("")
        scoped = cls("courier")
        self.assertEqual(await scoped.search("counter"), {"hits": []})
        (hit,) = (await scoped.search("pickup cutoff"))["hits"]
        self.assertEqual(hit["imageId"], "courier")
        result = await scoped.read(hit["ref"])
        self.assertIn("16:30", result["content"])
        self.check_receipt(result)
        records = [
            json.loads(f.read_text(encoding="utf-8")) for f in self.audit.glob("*.json")
        ]
        self.assertEqual([r["imageId"] for r in records], ["courier", "courier"])
        self.assertIn("error", await cls("not-mounted").search("pickup cutoff"))

    async def test_unavailable_audit_directory(self):
        # Receipts cannot be written inside a regular file.
        self.config["auditDir"] = str(self.path / "audit")
        self.save()
        self.assertEqual(
            await self.reader.search("cutoff"), {"error": "AUDIT_UNAVAILABLE"}
        )

    async def test_no_read_without_a_search_in_this_instance(self):
        self.assertIn("error", await self.reader.search("  "))
        self.assertIn("error", await self.reader.read("../file"))
        self.assertEqual(list(self.audit.iterdir()), [])
        (hit,) = (await self.reader.search("courier"))["hits"]
        forged = hit["ref"].replace("courier:", "counter:")
        self.assertIn("error", await self.reader.read(forged))
        other = llm.get_tools()["Knolo"]()
        self.assertIn("error", await other.read(hit["ref"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
