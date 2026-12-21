import tempfile
import unittest
from pathlib import Path

from integration import connect
from smoke import assert_receipt_matches_hit


class TestConnect(unittest.TestCase):
    def test_builds_separated_command_with_spaces(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "a config.json"
            cfg.write_text("{}")
            server = Path(tmp) / "mcp server.mjs"
            server.write_text("")
            calls = []

            def fake(**kwargs):
                calls.append(kwargs)
                return "tools"

            self.assertEqual(connect(cfg, "node", server, fake), "tools")
            self.assertEqual(
                calls,
                [{"command": "node", "args": [str(server), "--config", str(cfg)]}],
            )

    def test_missing_config_does_not_launch(self):
        with tempfile.TemporaryDirectory() as tmp:
            server = Path(tmp) / "server.mjs"
            server.write_text("")
            with self.assertRaises(FileNotFoundError):
                connect(
                    Path(tmp) / "missing.json",
                    "node",
                    server,
                    lambda **kw: self.fail("must not launch"),
                )

    def test_missing_server_does_not_launch(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "config.json"
            cfg.write_text("{}")
            with self.assertRaises(FileNotFoundError):
                connect(
                    cfg,
                    "node",
                    Path(tmp) / "missing.mjs",
                    lambda **kw: self.fail("must not launch"),
                )


class TestReceiptCorrelation(unittest.TestCase):
    def setUp(self):
        self.hit = {
            "receiptId": "qr_test",
            "imageId": "handbook",
            "stateRoot": "sha256-root",
            "objectId": "sha256-object",
            "kind": "chunk",
            "start": 0,
            "end": 55,
        }
        self.receipt = {
            "version": "openclaw-knolo-query-v1",
            "receiptId": "qr_test",
            "imageId": "handbook",
            "stateRoot": "sha256-root",
            "query": "annual enterprise refunds",
            "queryResult": {
                "stateRoot": "sha256-root",
                "hits": [{"objectId": "sha256-object", "kind": "chunk"}],
            },
            "returned": [{"objectId": "sha256-object", "start": 0, "end": 55}],
            "authorization": {
                "decision": "allow",
                "stateRoot": "sha256-root",
                "allowedHits": [{"objectId": "sha256-object"}],
            },
        }

    def test_correlates_receipt_and_returned_hit(self):
        self.assertEqual(assert_receipt_matches_hit(self.hit, self.receipt), "qr_test")

    def test_rejects_receipt_for_different_state(self):
        self.receipt["stateRoot"] = "sha256-other"
        with self.assertRaisesRegex(AssertionError, "state root"):
            assert_receipt_matches_hit(self.hit, self.receipt)

    def test_rejects_receipt_without_matching_hit(self):
        self.receipt["returned"] = []
        with self.assertRaisesRegex(AssertionError, "returned-range"):
            assert_receipt_matches_hit(self.hit, self.receipt)

    def test_rejects_denied_result(self):
        self.receipt["authorization"]["decision"] = "deny"
        with self.assertRaisesRegex(AssertionError, "allow decision"):
            assert_receipt_matches_hit(self.hit, self.receipt)


if __name__ == "__main__":
    unittest.main()
