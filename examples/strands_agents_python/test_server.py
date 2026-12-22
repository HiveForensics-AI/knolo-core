"""Validate configuration errors without launching an MCP process."""
import os
import unittest
from unittest.mock import patch

from server import knolo_client


class ServerConfigTests(unittest.TestCase):
    def test_rejects_missing_and_relative_paths(self):
        for config in ("", "relative/config.json"):
            with self.subTest(config=config), patch.dict(os.environ, {"KNOLO_MCP_CONFIG": config}):
                with self.assertRaisesRegex(ValueError, "absolute path"):
                    knolo_client()

    def test_rejects_invalid_arguments(self):
        for args in ("{", "null", "{}", "[1]", '["ok", false]'):
            env = {"KNOLO_MCP_CONFIG": os.path.abspath("config.json"), "KNOLO_MCP_ARGS": args}
            with self.subTest(args=args), patch.dict(os.environ, env):
                with self.assertRaises(ValueError):
                    knolo_client()


if __name__ == "__main__":
    unittest.main()
