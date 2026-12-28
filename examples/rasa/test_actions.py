import asyncio
import os
import unittest
from unittest.mock import AsyncMock, patch

from rasa_sdk import Tracker
from rasa_sdk.executor import CollectingDispatcher

from actions import ActionKnoloSearch, format_hits, server_parameters


def tracker(text):
    return Tracker.from_dict({
        "sender_id": "example", "slots": {}, "latest_message": {"text": text},
        "events": [], "paused": False, "followup_action": None,
        "active_loop": {}, "latest_action_name": None,
    })


class ActionTests(unittest.TestCase):
    def test_empty_message_does_not_connect(self):
        dispatcher = CollectingDispatcher()
        with patch("actions.search", new_callable=AsyncMock) as search:
            self.assertEqual(asyncio.run(ActionKnoloSearch().run(dispatcher, tracker(" "), {})), [])
            search.assert_not_awaited()
        self.assertIn("look up", dispatcher.messages[0]["text"])

    def test_search_uses_trimmed_query_and_cites_result(self):
        dispatcher = CollectingDispatcher()
        body = {"hits": [{"excerpt": "Refunds in 30 days.", "objectId": "obj_1"}],
                "receipts": [{"receiptId": "qr_1"}]}
        with patch("actions.search", new_callable=AsyncMock, return_value=body) as search:
            self.assertEqual(asyncio.run(ActionKnoloSearch().run(dispatcher, tracker(" refunds "), {})), [])
            search.assert_awaited_once_with("refunds")
        self.assertIn("[obj_1]", dispatcher.messages[0]["text"])
        self.assertIn("qr_1", dispatcher.messages[0]["text"])

    def test_failure_does_not_expose_local_details(self):
        dispatcher = CollectingDispatcher()
        with patch("actions.search", new_callable=AsyncMock, side_effect=ValueError("/private/path")):
            asyncio.run(ActionKnoloSearch().run(dispatcher, tracker("refunds"), {}))
        self.assertNotIn("/private/path", dispatcher.messages[0]["text"])

    def test_no_matches_and_invalid_results(self):
        self.assertIn("couldn’t find", format_hits({"hits": []}))
        with self.assertRaises(ValueError):
            format_hits({"hits": [{"excerpt": "missing id"}]})

    def test_configuration_preserves_argument_boundaries(self):
        with patch.dict(os.environ, {"KNOLO_MCP_CONFIG": "/tmp/a b/config.json",
                                    "KNOLO_MCP_COMMAND": "node",
                                    "KNOLO_MCP_ARGS": '["/tmp/a b/server.mjs"]'}):
            self.assertEqual(server_parameters().args,
                             ["/tmp/a b/server.mjs", "--config", "/tmp/a b/config.json"])
        with patch.dict(os.environ, {"KNOLO_MCP_CONFIG": "relative"}):
            with self.assertRaises(ValueError):
                server_parameters()
        with patch.dict(os.environ, {"KNOLO_MCP_CONFIG": "/tmp/config", "KNOLO_MCP_ARGS": "[1]"}):
            with self.assertRaises(ValueError):
                server_parameters()


if __name__ == "__main__":
    unittest.main()
