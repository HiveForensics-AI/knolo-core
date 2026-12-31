"""Invoke the Prompt flow DAG with a real local MCP process and no model."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from promptflow.core import Flow
from promptflow.exceptions import UserErrorException

from lookup import HIT_LIMIT, RECEIPT_FIELDS, _records

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "examples/google_adk_python/prepare-fixture.mjs"


class FlowTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name).resolve()
        subprocess.run(
            ["node", str(FIXTURE), str(self.root)], check=True, stdout=subprocess.PIPE
        )
        self.config = self.root / "knolo-mcp.json"
        env = patch.dict(os.environ, {
            "PATH": str(ROOT / "node_modules/.bin") + os.pathsep + os.environ["PATH"],
            "KNOLO_MCP_CONFIG": str(self.config),
            "PF_DISABLE_TRACING": "true",
        })
        env.start()
        self.addCleanup(env.stop)
        self.flow = Flow.load(source=Path(__file__).resolve().with_name("flow.dag.yaml"))

    def test_flow_excerpts_and_receipt(self):
        hits = self.flow(query="available")["evidence"]
        self.assertNotIn(str(self.root), json.dumps(hits))
        # Pin each support fixture excerpt to its source, regardless of ranking.
        self.assertCountEqual(
            [(hit["objectId"], hit["excerpt"]) for hit in hits],
            [
                (
                    "sha256-270b518998ed9ab6843dc9c4f66ffcd0aa848d0a8339a9fb09f5458ffff69263",
                    "Monthly plans are available within 14 days.",
                ),
                (
                    "sha256-5f7292b33ab6b0649b686cc61f9e206fac57ef55377192d985564c52c46a57fb",
                    "Annual enterprise refunds are available within 30 days.",
                ),
            ],
        )
        path = self.root / "audit" / (hits[0]["receiptId"] + ".json")
        receipt = json.loads(path.read_text())
        self.assertEqual(receipt["query"], "available")
        result = receipt["queryResult"]
        self.assertCountEqual(
            [hit["objectId"] for hit in hits],
            [hit["objectId"] for hit in result["hits"]],
        )
        for hit in hits:
            for key in ("imageId", "receiptId", "stateRoot"):
                self.assertEqual(hit[key], receipt[key])
            for key in ("planRoot", "resultRoot"):
                self.assertEqual(hit[key], result[key])

    def test_empty_results(self):
        with self.assertRaisesRegex(UserErrorException, "No matching Knolo evidence"):
            self.flow(query="bananas")

    def test_blank_query(self):
        with self.assertRaisesRegex(UserErrorException, "nonempty Knolo search"):
            self.flow(query="  ")

    def test_relative_config(self):
        os.environ["KNOLO_MCP_CONFIG"] = "knolo-mcp.json"
        with self.assertRaisesRegex(UserErrorException, "absolute path"):
            self.flow(query="available")

    def test_incorrect_image_pin(self):
        config = json.loads(self.config.read_text())
        config["mounts"][0]["sha256"] = "0" * 64
        self.config.write_text(json.dumps(config))
        with self.assertRaisesRegex(UserErrorException, "image pins|declined"):
            self.flow(query="available")


class RecordTests(unittest.TestCase):
    def test_joins_by_receipt_and_drops_unrelated_fields(self):
        receipts = [{key: f"{key}-{i}" for key in RECEIPT_FIELDS} for i in range(2)]
        hits = [
            {**receipt, "objectId": f"object-{i}", "excerpt": f"excerpt-{i}"}
            for i, receipt in enumerate(receipts)
        ]
        payload = {
            "version": 1,
            "receipts": list(reversed(receipts)),
            "hits": [dict(hit, internalPath="local-only") for hit in hits],
        }
        self.assertEqual(_records(payload), hits)

    def test_invalid_or_oversized_response(self):
        receipt = {key: key for key in RECEIPT_FIELDS}
        hit = {**receipt, "objectId": "id", "excerpt": "example"}
        valid = {"version": 1, "receipts": [receipt], "hits": [hit]}
        for update in (
            {"version": 2},
            {"receipts": None},
            {"hits": [hit] * (HIT_LIMIT + 1)},
            {"hits": [dict(hit, excerpt=" ")]},
            {"hits": [dict(hit, objectId=None)]},
        ):
            with self.subTest(fields=list(update)), self.assertRaises(ValueError):
                _records({**valid, **update})

    def test_mismatched_receipt_fails_whole_result(self):
        receipt = {key: key for key in RECEIPT_FIELDS}
        hit = {**receipt, "objectId": "id", "excerpt": "example"}
        for key in RECEIPT_FIELDS:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "No matching receipt"):
                _records({
                    "version": 1,
                    "hits": [hit, {**hit, key: "other"}],
                    "receipts": [receipt],
                })


if __name__ == "__main__":
    unittest.main(verbosity=2)
