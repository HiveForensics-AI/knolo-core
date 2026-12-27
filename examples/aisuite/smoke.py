"""Exercise the real aisuite tool dispatcher, stdio server and CLI locally."""

import base64
import hashlib
import json
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from aisuite.utils.tools import Tools
from knolo_tool import ROOT, EvidenceError, knolo_tool, receipt


class Smoke(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(prefix="knolo aisuite ")
        self.addCleanup(tmp.cleanup)
        fixture = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
        subprocess.run(["node", fixture, tmp.name], check=True, capture_output=True)
        self.config = Path(tmp.name) / "knolo-mcp.json"
        self.data = json.loads(self.config.read_bytes())
        self.mount = self.data["mounts"][0]

    def invoke(self, quote, query):
        tools = Tools([quote])
        (spec,) = tools.tools()
        fn = spec["function"]
        self.assertEqual(fn["name"], "knolo_quote")
        self.assertEqual(list(fn["parameters"]["properties"]), ["query"])
        call = {"name": fn["name"], "arguments": json.dumps({"query": query})}
        return tools.execute({"function": call})[0]

    def test_replay_after_disconnect(self):
        with knolo_tool(self.config, self.mount["id"]) as quote:
            answer = self.invoke(quote, "  ｅnterprise  refunds  ")
            self.assertEqual(
                answer["quote"],
                "Annual enterprise refunds are available within 30 days.",
            )
            self.assertEqual(answer["anchor"]["stateRoot"], self.mount["stateRoot"])
            for query in ("enterprise orchard", "orchard", "enterprise OR orchard"):
                self.assertEqual(self.invoke(quote, query), {"status": "no_full_match"})

        bundle = self.config.parent / "offline.json"
        receipt("export", answer["receiptId"], "--config", self.config, "--out", bundle)
        saved = json.loads(bundle.read_bytes())
        self.assertEqual(saved["receipt"]["query"], "enterprise refunds")
        args = ["--pack", self.mount["path"]]
        self.assertTrue(receipt("verify", bundle, *args)["ok"])
        self.assertEqual(receipt("cite", bundle, *args), answer["citation"])
        print(json.dumps(answer, indent=2))
        edited = json.loads(bundle.read_bytes())
        edited["receipt"]["query"] = "orchard"
        bundle.write_text(json.dumps(edited), encoding="utf-8")
        with self.assertRaises(subprocess.CalledProcessError):
            receipt("cite", bundle, *args)

    def assert_recorded_prefix(self, size):
        records = Path(self.data["auditDir"]).glob("qr_*.json")
        (record,) = [json.loads(p.read_bytes()) for p in records]
        self.assertEqual(record["match"], "all")
        (span,) = record["returned"]
        self.assertEqual((span["start"], span["end"]), (0, size))

    def test_six_byte_excerpt(self):
        self.data["maxExcerptBytes"] = 6
        self.config.write_text(json.dumps(self.data), encoding="utf-8")
        with knolo_tool(self.config, self.mount["id"]) as quote:
            self.assertEqual(
                self.invoke(quote, "enterprise refunds"),
                {"status": "excerpt_incomplete"},
            )

        self.assert_recorded_prefix(6)

    def test_default_excerpt(self):
        fixture = Path(__file__).with_name("long-fixture.mjs")
        policy = Path(self.mount["policyPath"]).read_bytes()
        image = json.loads(subprocess.check_output(["node", fixture], input=policy))
        raw = base64.b64decode(image["bytes"])
        Path(self.mount["path"]).write_bytes(raw)
        self.mount.update(
            sha256=hashlib.sha256(raw).hexdigest(), stateRoot=image["stateRoot"]
        )
        self.config.write_text(json.dumps(self.data), encoding="utf-8")
        with knolo_tool(self.config, self.mount["id"]) as quote:
            for query in (
                "enterprise refunds",
                "paid invoices",
                "annual paid",
                '"terms annual"',
            ):
                with self.subTest(query=query):
                    self.assertEqual(
                        self.invoke(quote, query), {"status": "excerpt_incomplete"}
                    )
                    if query == "enterprise refunds":
                        self.assert_recorded_prefix(1600)
            self.assertEqual(self.invoke(quote, 'the "annual terms"')["status"], "ok")

    def test_javascript_whitespace(self):
        with knolo_tool(self.config, self.mount["id"]) as quote:
            for query in ("\ufeffenterprise refunds", "enterprise\ufeffrefunds"):
                with self.subTest(query=query):
                    answer = self.invoke(quote, query)
                    self.assertIn("enterprise refunds", answer["quote"])

    def test_audit_error_is_not_a_quote(self):
        self.data["auditDir"] = str(self.config / "unwritable")
        self.config.write_text(json.dumps(self.data), encoding="utf-8")
        with (
            knolo_tool(self.config, self.mount["id"]) as quote,
            self.assertRaisesRegex(EvidenceError, "AUDIT_UNAVAILABLE"),
        ):
            self.invoke(quote, "enterprise refunds")

    def test_changed_image(self):
        with knolo_tool(self.config, self.mount["id"]) as quote:
            with Path(self.mount["path"]).open("ab") as image:
                image.write(b"changed")
            with self.assertRaises(EvidenceError):
                self.invoke(quote, "enterprise refunds")


if __name__ == "__main__":
    unittest.main(verbosity=2)
