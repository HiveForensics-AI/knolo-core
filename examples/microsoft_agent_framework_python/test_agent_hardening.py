from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path

import pytest


def _load_agent():
    af = types.ModuleType("agent_framework")
    class _Dummy:
        def __init__(self, *a, **kw): self.kw = kw
    af.Agent = _Dummy
    af.MCPStdioTool = _Dummy
    sys.modules["agent_framework"] = af
    path = Path(__file__).with_name("agent.py")
    spec = importlib.util.spec_from_file_location("test_ms_agent", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_agent_env_validation(monkeypatch):
    mod = _load_agent()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_CONFIG": "/tmp/a\x00b.json"})
    with pytest.raises(ValueError, match="NUL"):
        mod.mcp_config_path()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "   "})
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.server_command()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "npx", "KNOLO_MCP_ARGS": "{bad"})
    with pytest.raises(ValueError, match="valid JSON"):
        mod.server_command()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "npx", "KNOLO_MCP_ARGS": r'["ok", "bad\u0000"]'})
    with pytest.raises(ValueError, match="NUL"):
        mod.server_command()
