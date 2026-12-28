"""Validate the example's local launch contract without starting a server."""

import os
import unittest
from pathlib import Path
from unittest.mock import patch

from agent import PUBLISHED_PACKAGE, server_params


class ConfigTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(os.environ, {}, clear=True)
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.config = Path.cwd() / "config with spaces.json"

    def test_published_server_is_pinned(self):
        params = server_params(self.config)
        self.assertEqual(params.command, "npx")
        self.assertEqual(
            params.args, ["-y", PUBLISHED_PACKAGE, "--config", str(self.config)]
        )

    def test_preserves_explicit_argument_boundaries(self):
        os.environ.update(
            {
                "KNOLO_MCP_COMMAND": "node",
                "KNOLO_MCP_ARGS": '["/path with spaces/server.mjs"]',
                "KNOLO_MCP_CONFIG": str(self.config),
            }
        )
        params = server_params()
        self.assertEqual(params.command, "node")
        self.assertEqual(
            params.args, ["/path with spaces/server.mjs", "--config", str(self.config)]
        )

    def test_requires_absolute_config(self):
        with self.assertRaises(ValueError):
            server_params(Path("relative.json"))
        os.environ["KNOLO_MCP_CONFIG"] = "relative.json"
        with self.assertRaises(ValueError):
            server_params()

    def test_requires_config(self):
        with self.assertRaises(ValueError):
            server_params()

    def test_rejects_invalid_argument_vectors(self):
        for raw in ('{"args": []}', '["server", 42]', '"server"', "null", "["):
            with self.subTest(raw=raw):
                os.environ["KNOLO_MCP_ARGS"] = raw
                with self.assertRaises(ValueError):
                    server_params(self.config)

    def test_rejects_empty_command(self):
        os.environ["KNOLO_MCP_COMMAND"] = " "
        with self.assertRaises(ValueError):
            server_params(self.config)


if __name__ == "__main__":
    unittest.main()
