import os
from pathlib import Path
import unittest
from unittest.mock import patch

from server import knolo_client


class ServerConfigTests(unittest.TestCase):
    def test_explicit_invalid_paths(self):
        with self.assertRaisesRegex(ValueError, "absolute"):
            knolo_client(Path("relative/config.json"))

    def test_invalid_arguments(self):
        for args in ("{", "null", "{}", "[1]", '["ok", false]'):
            with self.subTest(args=args), patch.dict(os.environ, {"KNOLO_MCP_ARGS": args}):
                with self.assertRaises(ValueError):
                    knolo_client(Path.cwd() / "config.json")


if __name__ == "__main__":
    unittest.main()
