"""Exercise real Knolo V5 calls and Sentry span envelopes without a network."""

import base64
import json
from pathlib import Path
import unittest

import sentry_sdk as sdk
from sentry_sdk.transport import Transport
from knolo import InvalidKnowledgeImageError, query_knowledge_image_v5

from knolo_tool import PinMismatch, search

FIXTURES = Path(__file__).resolve().parents[2] / "conformance" / "v5"
IMAGE = base64.b64decode((FIXTURES / "knowledge-image-v5.fixture.base64").read_bytes())
ROOT = json.loads((FIXTURES / "golden.json").read_text(encoding="utf-8"))[
    "singleMetadataObject"
]["stateRoot"]
ALLOWED = {
    "sentry.op",
    "gen_ai.operation.name",
    "gen_ai.tool.name",
    "knolo.mode",
    "knolo.hits",
    "knolo.outcome",
}


def limit_attributes(span, hint):
    attrs = span["attributes"]
    span["attributes"] = {k: attrs[k] for k in attrs.keys() & ALLOWED}
    return span


class InMemory(Transport):
    def __init__(self):
        super().__init__()
        self.spans = []

    def capture_envelope(self, envelope):
        for item in envelope.items:
            if item.type == "span":
                self.spans.extend(json.loads(item.get_bytes())["items"])


class TraceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.transport = InMemory()
        sdk.init(
            dsn="https://offline@traces.invalid/1",
            transport=cls.transport,
            default_integrations=False,
            auto_enabling_integrations=False,
            send_client_reports=False,
            traces_sample_rate=1.0,
            before_send_span=limit_attributes,
        )

    def check_trace(self, outcome, mode=None, count=None):
        sdk.flush()
        spans = self.transport.spans
        self.assertEqual(len({s["trace_id"] for s in spans}), 1)
        by_name = {s["name"]: s for s in spans}
        tool = by_name.pop("execute_tool knolo_search_v5")
        expected = {"knolo.mount"}
        if outcome not in {"pin_mismatch", "invalid_image"}:
            expected.add("knolo.query")
        self.assertEqual(set(by_name), expected)
        self.assertEqual(len(spans), len(expected) + 1)
        for child in by_name.values():
            self.assertEqual(child["parent_span_id"], tool["span_id"])
        attrs = {k: a["value"] for k, a in tool["attributes"].items()}
        self.assertEqual(attrs["gen_ai.operation.name"], "execute_tool")
        self.assertEqual(attrs["gen_ai.tool.name"], "knolo_search_v5")
        self.assertEqual(attrs["knolo.outcome"], outcome)
        self.assertEqual(attrs.get("knolo.mode"), mode)
        self.assertEqual(attrs.get("knolo.hits"), count)
        self.assertEqual(tool["status"] == "ok", count is not None)
        for marker in ("hello", "PRIVATE_QUERY", ROOT, "wrong-pin"):
            self.assertNotIn(marker, json.dumps(spans))

    def test_search(self):
        for query, mode, count in [
            ("hello", "lexical", 1),
            ("PRIVATE_QUERY", "lexical", 0),
            ('FROM metadata SEARCH "hello" LIMIT 10', "eql", 1),
            ('FROM metadata SEARCH "PRIVATE_QUERY" LIMIT 10', "eql", 0),
        ]:
            with self.subTest(query=query):
                self.transport.spans.clear()
                sdk.new_trace()
                expected = query_knowledge_image_v5(IMAGE, query)
                self.assertEqual(search(IMAGE, query, expected_root=ROOT), expected)
                self.check_trace("hit" if count else "empty", mode, count)

    def test_errors(self):
        for data, pin, query, error, outcome in [
            (IMAGE, "wrong-pin", "hello", PinMismatch, "pin_mismatch"),
            (IMAGE[:16], ROOT, "hello", InvalidKnowledgeImageError, "invalid_image"),
            (IMAGE, ROOT, "FROM PRIVATE_QUERY LIMIT 0", ValueError, "invalid_query"),
        ]:
            with self.subTest(outcome=outcome):
                self.transport.spans.clear()
                sdk.new_trace()
                with self.assertRaises(error):
                    search(data, query, expected_root=pin)
                self.check_trace(outcome)

    def test_attaches_to_the_callers_trace(self):
        self.transport.spans.clear()
        sdk.new_trace()
        with sdk.start_span(name="example host", attributes={"query": "PRIVATE_QUERY"}):
            search(IMAGE, "hello", expected_root=ROOT)
        sdk.flush()
        spans = self.transport.spans
        self.assertEqual(len(spans), 4)
        by_name = {s["name"]: s for s in spans}
        host = by_name["example host"]
        tool = by_name["execute_tool knolo_search_v5"]
        self.assertEqual(tool["parent_span_id"], host["span_id"])
        self.assertEqual(tool["trace_id"], host["trace_id"])
        self.assertNotIn("PRIVATE_QUERY", json.dumps(spans))


if __name__ == "__main__":
    unittest.main()
