"""Run the documented smoke with a zero-hit image in both mount orders."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE.parent


class SmokeTest(unittest.TestCase):
    def test_receipt_belongs_to_the_refunds_hit(self):
        for windows_first in (True, False):
            with self.subTest(windows_first=windows_first):
                self.check_order(windows_first)

    def check_order(self, windows_first):
        with tempfile.TemporaryDirectory() as tmp:
            fixture = EXAMPLES / "google_adk_python" / "prepare-fixture.mjs"
            subprocess.run(["node", fixture, tmp], check=True, stdout=subprocess.DEVNULL)
            config_path = Path(tmp) / "knolo-mcp.json"
            config = json.loads(config_path.read_text(encoding="utf-8"))
            windows = EXAMPLES / "windows-node-ci-pack" / "verification"
            pins = json.loads((windows / "pins.json").read_text(encoding="utf-8"))
            pin = pins["scopes"]["skills"]
            mount = {
                "id": "skills",
                "path": str(windows / "skills.v5"),
                "policyPath": str(windows / "policy.json"),
                "sha256": pin["sha256"],
                "stateRoot": pin["stateRoot"],
                "agents": ["mcp"],
                "principal": "box:reader",
            }
            config["mounts"].insert(0 if windows_first else 1, mount)
            config_path.write_text(json.dumps(config), encoding="utf-8")
            server = EXAMPLES.parent / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"
            result = subprocess.run(
                [sys.executable, HERE / "smoke.py"],
                env={
                    **os.environ,
                    "KNOLO_MCP_CONFIG": str(config_path),
                    "KNOLO_MCP_COMMAND": "node",
                    "KNOLO_MCP_ARGS": json.dumps([str(server)]),
                },
                stdout=subprocess.PIPE,
                timeout=60,
                check=True,
            )
            output = json.loads(result.stdout)
            audit = Path(config["auditDir"])
            records = [json.loads(p.read_bytes()) for p in audit.glob("qr_*.json")]
            self.assertEqual(len(records), 2)
            self.assertEqual(
                {r["imageId"]: r["hitCount"] for r in records},
                {"skills": 0, "support-policy": 1},
            )
            receipt = next(r for r in records if r["receiptId"] == output["receiptId"])
            self.assertEqual(receipt["imageId"], "support-policy")
            self.assertEqual(receipt["returned"][0]["objectId"], output["objectId"])


if __name__ == "__main__":
    unittest.main()
