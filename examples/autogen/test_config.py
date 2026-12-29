"""Configuration validation without starting a server."""
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from agent import server_params


class ConfigTests(unittest.TestCase):
    def test_requires_absolute_path(self):
        with self.assertRaises(ValueError):
            server_params(Path("relative.json"))

    def test_preserves_argument_boundaries(self):
        with patch.dict(os.environ, {
            "KNOLO_MCP_COMMAND": "node",
            "KNOLO_MCP_ARGS": '["/path with spaces/server.mjs"]',
        }):
            config = Path.cwd() / "config with spaces.json"
            params = server_params(config)
            self.assertEqual(params.command, "node")
            self.assertEqual(params.args, ["/path with spaces/server.mjs", "--config", str(config)])

    def test_rejects_non_string_args(self):
        with patch.dict(os.environ, {"KNOLO_MCP_ARGS": '["server", 42]'}):
            with self.assertRaises(ValueError):
                server_params(Path.cwd() / "config.json")

    def test_rejects_missing_config(self):
        with patch.dict(os.environ, {"KNOLO_MCP_CONFIG": ""}):
            with self.assertRaises(ValueError):
                server_params()


if __name__ == "__main__":
    unittest.main()
