"""Exercise the actual Rasa action executor and local Knolo MCP server."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rasa_sdk.executor import ActionExecutor

from actions import ActionSearchKnolo

HERE = Path(__file__).resolve().parent


class ActionTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="knolo-rasa-")
        cls.config = Path(cls.temp.name) / "knolo-mcp.json"
        subprocess.run(
            ["node", str(HERE / "prepare-fixture.mjs"), cls.temp.name],
            check=True, capture_output=True, text=True,
        )

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    async def invoke(self, text, config):
        executor = ActionExecutor()
        executor.register_action(ActionSearchKnolo)
        payload = {
            "next_action": "action_search_knolo",
            "domain": {},
            "tracker": {"sender_id": "offline-test", "latest_message": {"text": text}},
        }
        with patch.dict(os.environ, {"KNOLO_MCP_CONFIG": str(config)}):
            result = await executor.run(payload)
        self.assertEqual(result.events, [])
        return result.responses[0]["text"]

    async def test_search_returns_excerpt_and_receipt(self):
        response = await self.invoke("enterprise refunds", self.config)
        self.assertIn("Annual enterprise refunds are available within 30 days.", response)
        self.assertRegex(response, r"Receipt: qr_[a-zA-Z0-9]+")

    async def test_no_match(self):
        response = await self.invoke("zznonexistentterm", self.config)
        self.assertEqual(response, "No matching knowledge was found.")

    async def test_invalid_query_does_not_start_server(self):
        response = await self.invoke("x" * 1001, self.config.parent / "missing.json")
        self.assertEqual(response, "Please provide a shorter search question.")

    async def test_missing_config_fails_closed(self):
        response = await self.invoke("enterprise refunds", self.config.parent / "missing.json")
        self.assertEqual(response, "Knowledge search is unavailable. Please try again later.")

    async def test_unavailable_audit_fails_closed(self):
        config = json.loads(self.config.read_text(encoding="utf-8"))
        blocker = self.config.parent / "not-a-directory"
        blocker.write_text("blocked", encoding="utf-8")
        config["auditDir"] = str(blocker / "audit")
        blocked = self.config.parent / "blocked.json"
        blocked.write_text(json.dumps(config), encoding="utf-8")
        response = await self.invoke("enterprise refunds", blocked)
        self.assertEqual(response, "Knowledge search is unavailable. Please try again later.")


if __name__ == "__main__":
    unittest.main()
