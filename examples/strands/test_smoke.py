"""Exercise the Strands handoff and the failure cases without a model."""

import json
import shutil
import subprocess
import unittest
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import smoke


class HandoffTests(unittest.TestCase):
    reader: Path
    receipt_id: str

    @classmethod
    def setUpClass(cls) -> None:
        reader = TemporaryDirectory(prefix="knolo-recipient-")
        cls.addClassCleanup(reader.cleanup)
        cls.reader = Path(reader.name)
        cls.receipt_id = smoke.handoff(cls.reader)

    def setUp(self) -> None:
        copy = TemporaryDirectory(prefix="strands check ")
        self.addCleanup(copy.cleanup)
        self.work = Path(copy.name)
        shutil.copytree(self.reader, self.work, dirs_exist_ok=True)
        self.bundle = self.work / "query.receipt.json"
        self.pack = self.work / "demo.v5"

    def test_only_public_files_reach_the_reader(self) -> None:
        self.assertEqual(
            set(self.reader.iterdir()),
            {self.reader / self.bundle.name, self.reader / self.pack.name},
        )
        report = smoke.verify(self.work, self.receipt_id)
        pins = json.loads((smoke.DEMO / "pins.json").read_bytes())
        self.assertEqual(report["check"]["stateRoot"], pins["stateRoot"])
        self.assertEqual(report["check"]["byteSha256"], pins["sha256"])
        bundle = json.loads(self.bundle.read_bytes())
        self.assertEqual(bundle["redacted"], {"caller": True})
        self.assertEqual(bundle["receipt"]["query"], smoke.QUERY)
        self.assertNotIn("caller", bundle["receipt"])
        self.assertNotIn("recordDigest", bundle["receipt"])
        for value in smoke.CALLER.values():
            self.assertNotIn(value, json.dumps([bundle, report]))
            self.assertNotIn(value.encode(), self.pack.read_bytes())

    def test_a_verified_private_query_is_still_private(self) -> None:
        config = smoke.configure(self.work)
        private_query = "enterprise refunds or case-472"
        hit = smoke.search(config, private_query)
        smoke.receipt(
            self.work,
            "export",
            hit["receiptId"],
            "--config",
            config,
            "--redact",
            "--out",
            "private.json",
        )
        check = smoke.receipt(self.work, "verify", "private.json", "--pack", self.pack)
        self.assertTrue(check["ok"] and check["redactedCaller"])
        bundle = json.loads((self.work / "private.json").read_bytes())
        self.assertEqual(bundle["receipt"]["query"], private_query)
        with self.assertRaisesRegex(ValueError, "private question"):
            smoke.check_shareable(bundle)

    def test_sender_rejects_caller_data_even_outside_the_caller_field(self) -> None:
        bundle = json.loads(self.bundle.read_bytes())
        bundle["receipt"]["query"] += " " + smoke.CALLER["sessionId"]
        with self.assertRaisesRegex(ValueError, "Caller details"):
            smoke.check_shareable(bundle)

    def assert_rejected(self, message: str) -> None:
        for command in ("verify", "cite"):
            with self.subTest(command=command):
                result = subprocess.run(
                    [
                        "node",
                        smoke.CLI,
                        "receipt",
                        command,
                        self.bundle,
                        "--pack",
                        self.pack,
                    ],
                    check=False,
                    cwd=self.work,
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                self.assertEqual(result.returncode, 1)
                self.assertIn(message, result.stderr)
                self.assertEqual(result.stdout, "")

    def test_editing_the_public_query_breaks_replay(self) -> None:
        bundle = json.loads(self.bundle.read_bytes())
        bundle["receipt"]["query"] = "hidden"
        self.bundle.write_text(json.dumps(bundle), encoding="utf-8")
        self.assert_rejected("query text does not match its plan")

    def test_changed_pack_bytes_break_replay(self) -> None:
        data = bytearray(self.pack.read_bytes())
        data[-1] ^= 1
        self.pack.write_bytes(data)
        self.assert_rejected("pack byte digest mismatch")

    def test_a_failed_audit_does_not_return_a_hit(self) -> None:
        config = smoke.configure(self.work)
        settings = json.loads(config.read_bytes())
        settings["auditDir"] = str(config / "blocked")
        config.write_text(json.dumps(settings), encoding="utf-8")
        with smoke.local_client(config) as client:
            result = client.call_tool_sync(
                "blocked",
                "knolo_search",
                {"query": smoke.QUERY},
                read_timeout_seconds=timedelta(seconds=30),
            )
        self.assertEqual(result["status"], "error")
        self.assertIn("AUDIT_UNAVAILABLE", json.dumps(result["content"]))
        self.assertFalse(result.get("structuredContent"))


if __name__ == "__main__":
    unittest.main()
