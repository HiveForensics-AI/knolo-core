from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path

import pytest


def _load_server():
    hi = types.ModuleType("haystack_integrations")
    hit = types.ModuleType("haystack_integrations.tools")
    him = types.ModuleType("haystack_integrations.tools.mcp")
    class _DummyToolset:
        def __init__(self, **kw): self.kw = kw
    class _DummyInfo:
        def __init__(self, **kw): self.kw = kw
    him.MCPToolset = _DummyToolset
    him.StdioServerInfo = _DummyInfo
    sys.modules["haystack_integrations"] = hi
    sys.modules["haystack_integrations.tools"] = hit
    sys.modules["haystack_integrations.tools.mcp"] = him
    path = Path(__file__).with_name("server.py")
    spec = importlib.util.spec_from_file_location("test_haystack_server", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_mcp_config_path_rejects_nul_and_relative(monkeypatch):
    mod = _load_server()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_CONFIG": "/tmp/a\x00b.json"})
    with pytest.raises(ValueError, match="NUL"):
        mod.mcp_config_path()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_CONFIG": "relative.json"})
    with pytest.raises(ValueError, match="absolute"):
        mod.mcp_config_path()


def test_server_args_rejects_malformed_json_and_nul(monkeypatch):
    mod = _load_server()
    monkeypatch.setenv("KNOLO_MCP_ARGS", "{not-json")
    with pytest.raises(ValueError, match="valid JSON"):
        mod.server_args()
    monkeypatch.setenv("KNOLO_MCP_ARGS", r'["ok", "bad\u0000arg"]')
    with pytest.raises(ValueError, match="NUL"):
        mod.server_args()


def test_command_rejects_blank_and_nul(monkeypatch, tmp_path):
    mod = _load_server()
    cfg = tmp_path / "knolo-mcp.json"
    monkeypatch.delenv("KNOLO_MCP_ARGS", raising=False)
    monkeypatch.setenv("KNOLO_MCP_COMMAND", "   ")
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.knolo_toolset(cfg)
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "npx\x00bad"})
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.knolo_toolset(cfg)
