from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server  # noqa: E402


class LangflowServerConfigTests(unittest.TestCase):
    def test_replaces_equals_form_config_without_duplicating_flag(self):
        target = Path(__file__).resolve()
        with mock.patch.dict(
            "os.environ",
            {"KNOLO_MCP_ARGS": json.dumps(["-y", "@knolo/mcp@0.2.5", "--config=/old/knolo.json"])},
            clear=False,
        ):
            value = server.stdio_server_value(target)
        self.assertEqual(value["config"]["args"], ["-y", "@knolo/mcp@0.2.5", "--config", str(target)])

    def test_rejects_repeated_and_malformed_config_flags(self):
        target = Path(__file__).resolve()
        for bad_args in (
            ["--config", "/a.json", "--config", "/b.json"],
            ["--config=/a.json", "--config=/b.json"],
            ["--config", "--other"],
            ["--config="],
        ):
            with mock.patch.dict("os.environ", {"KNOLO_MCP_ARGS": json.dumps(bad_args)}, clear=False):
                with self.assertRaises(ValueError):
                    server.command_args(target)

    def test_rejects_blank_command_and_relative_config_path(self):
        target = Path(__file__).resolve()
        with mock.patch.dict("os.environ", {"KNOLO_MCP_COMMAND": "   "}, clear=False):
            with self.assertRaises(ValueError):
                server.command_args(target)
        with self.assertRaises(ValueError):
            server.command_args(Path("relative/knolo-mcp.json"))


if __name__ == "__main__":
    unittest.main()
