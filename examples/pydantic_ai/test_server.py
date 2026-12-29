from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

import types
for mod_name in ("fastmcp", "fastmcp.client", "fastmcp.client.transports", "pydantic_ai", "pydantic_ai.mcp"):
    sys.modules.setdefault(mod_name, types.ModuleType(mod_name))
class _Transport:
    def __init__(self, *, command, args):
        self.command = command
        self.args = args
class _Toolset:
    def __init__(self, transport, **kwargs):
        self.transport = transport
        self.kwargs = kwargs
sys.modules["fastmcp.client.transports"].StdioTransport = _Transport
sys.modules["pydantic_ai.mcp"].MCPToolset = _Toolset


def _load_server():
    path = Path(__file__).resolve().with_name("server.py")
    spec_obj = importlib.util.spec_from_file_location("knolo_example_pydantic_ai_server", path)
    assert spec_obj is not None and spec_obj.loader is not None
    mod = importlib.util.module_from_spec(spec_obj)
    spec_obj.loader.exec_module(mod)
    return mod


server = _load_server()


class ServerConfigTests(unittest.TestCase):
    def test_replaces_existing_config_flags_without_duplicating(self):
        target = Path(__file__).resolve()
        for existing in (
            ["-y", "@knolo/mcp@0.2.5", "--config=/old/knolo.json"],
            ["-y", "@knolo/mcp@0.2.5", "--config", "/old/knolo.json"],
        ):
            with mock.patch.dict("os.environ", {"KNOLO_MCP_ARGS": json.dumps(existing)}, clear=False):
                args = server.knolo_toolset(target).transport.args
            self.assertEqual(args, ["-y", "@knolo/mcp@0.2.5", "--config", str(target)])

    def test_rejects_repeated_and_malformed_config_flags(self):
        target = Path(__file__).resolve()
        for bad_args in (
            ["--config", "/a.json", "--config", "/b.json"],
            ["--config=/a.json", "--config=/b.json"],
            ["--config", "--other"],
            ["--config="],
            ["--config"],
        ):
            with mock.patch.dict("os.environ", {"KNOLO_MCP_ARGS": json.dumps(bad_args)}, clear=False):
                with self.assertRaises(ValueError):
                    server.knolo_toolset(target)

    def test_rejects_blank_command_and_relative_config_path(self):
        target = Path(__file__).resolve()
        with mock.patch.dict("os.environ", {"KNOLO_MCP_COMMAND": "   "}, clear=False):
            with self.assertRaises(ValueError):
                server.knolo_toolset(target)
        with self.assertRaises(ValueError):
            server.knolo_toolset(Path("relative/knolo-mcp.json"))


if __name__ == "__main__":
    unittest.main()
