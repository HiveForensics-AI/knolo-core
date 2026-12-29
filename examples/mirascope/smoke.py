"""Exercise Mirascope dispatch without a provider, API key or model call."""

import json
import unittest
from pathlib import Path

from knolo import mount_knowledge_image_v5
from mirascope import llm

from evidence import _span, evidence_tools

DEMO = Path(__file__).resolve().parents[1] / "glama"
DATA = (DEMO / "demo.v5").read_bytes()
PINS = json.loads((DEMO / "pins.json").read_text(encoding="utf-8"))


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.tools = evidence_tools(DATA, digest=PINS["sha256"], state_root=PINS["stateRoot"])
        self.kit = llm.Toolkit(self.tools)

    def dispatch(self, name, **args):
        call = llm.ToolCall(id="offline", name=name, args=json.dumps(args))
        return self.kit.execute(call)

    def run_tool(self, name, **args):
        output = self.dispatch(name, **args)
        self.assertIsNone(output.error)
        return output.result

    def test_interleaved_search_and_quote(self):
        first = self.run_tool("knolo_search", query="refunds")
        self.assertEqual(first["state_root"], PINS["stateRoot"])
        hit, = first["hits"]
        other = self.run_tool("knolo_search", query="integrity")["hits"][0]
        self.assertNotEqual(hit["object_id"], other["object_id"])
        original = next(obj.bytes for obj in mount_knowledge_image_v5(DATA).objects
                        if obj.id == hit["object_id"])
        for phrase in ("Annual enterprise refunds are available within 30 days.",
                       "Monthly plans are available within 14 days."):
            self.assertIn(phrase, hit["excerpt"])
            ref = self.run_tool("knolo_quote", query="refunds",
                                object_id=hit["object_id"], quote=phrase)
            self.assertTrue(ref["found"])
            self.assertEqual(ref["object_id"], hit["object_id"])
            self.assertEqual(ref["state_root"], first["state_root"])
            self.assertEqual(original[ref["start_byte"]:ref["end_byte"]], phrase.encode())

    def test_reject_invented_or_irrelevant_quotes(self):
        hit = self.run_tool("knolo_search", query="refunds")["hits"][0]
        oid = hit["object_id"]
        for query, key, quote in (
            ("refunds", oid, "Monthly plans are available within 30 days."),
            ("integrity", oid, "14 days"),
            ("refunds", "invented", "14 days"),
            ("refunds", oid, " "),
        ):
            self.assertEqual(self.run_tool("knolo_quote", query=query, object_id=key,
                                           quote=quote), {"found": False})

    def test_search_scope(self):
        self.assertEqual(set(self.tools[0].parameters.properties), {"query"})
        self.assertEqual(set(self.tools[1].parameters.properties), {"query", "object_id", "quote"})
        self.assertEqual(self.run_tool("knolo_search", query="quasar")["hits"], [])
        for query in ("   ", "  fRoM objects", "x" * 257):
            self.assertIsNotNone(self.dispatch("knolo_search", query=query).error)

    def test_pin_mismatches(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            evidence_tools(DATA + b"x", digest=PINS["sha256"], state_root=PINS["stateRoot"])
        with self.assertRaisesRegex(ValueError, "State root"):
            evidence_tools(DATA, digest=PINS["sha256"], state_root="sha256-" + "0" * 64)

    def test_utf8_first_occurrence_and_invalid_input(self):
        raw = "€ 月付 14 天 / 月付 14 天".encode()
        self.assertEqual(_span(raw, "月付"), (4, 10))
        self.assertIsNone(_span(b"\xff" + raw, "月付"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
