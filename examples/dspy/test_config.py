import os
import unittest
from unittest.mock import patch

from bridge import server_params


class ConfigTests(unittest.TestCase):
    def test_path_must_be_absolute(self):
        for value in ("", "relative/config.json"):
            with self.subTest(value=value), patch.dict(os.environ, {"KNOLO_MCP_CONFIG": value}):
                with self.assertRaisesRegex(ValueError, "absolute path"):
                    server_params()

    def test_arguments_must_be_strings(self):
        for args in ("{", "null", "{}", "[1]", '["ok", false]'):
            env = {"KNOLO_MCP_CONFIG": os.path.abspath("config.json"), "KNOLO_MCP_ARGS": args}
            with self.subTest(args=args), patch.dict(os.environ, env):
                with self.assertRaises(ValueError):
                    server_params()

    def test_command_and_config_are_separate_arguments(self):
        env = {"KNOLO_MCP_CONFIG": "/tmp/config with spaces.json", "KNOLO_MCP_COMMAND": "node", "KNOLO_MCP_ARGS": '["server.mjs"]'}
        with patch.dict(os.environ, env):
            params = server_params()
        self.assertEqual(params.command, "node")
        self.assertEqual(params.args, ["server.mjs", "--config", env["KNOLO_MCP_CONFIG"]])


if __name__ == "__main__":
    unittest.main()
