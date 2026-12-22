from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path

import pytest


def _load_agent(monkeypatch):
    monkeypatch.delenv("KNOLO_MCP_CONFIG", raising=False)
    for name in [
        "google",
        "google.adk",
        "google.adk.agents",
        "google.adk.agents.llm_agent",
        "google.adk.tools",
        "google.adk.tools.mcp_tool",
        "google.adk.tools.mcp_tool.mcp_session_manager",
        "google.adk.tools.mcp_tool.mcp_toolset",
        "mcp",
    ]:
        sys.modules[name] = types.ModuleType(name)
    class _Dummy:
        def __init__(self, *a, **kw): self.kw = kw
    sys.modules["google.adk.agents.llm_agent"].LlmAgent = _Dummy
    sys.modules["google.adk.tools.mcp_tool.mcp_session_manager"].StdioConnectionParams = _Dummy
    sys.modules["google.adk.tools.mcp_tool.mcp_toolset"].McpToolset = _Dummy
    sys.modules["mcp"].StdioServerParameters = _Dummy
    path = Path(__file__).with_name("agent.py")
    spec = importlib.util.spec_from_file_location("test_google_adk_agent", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_agent_env_validation(monkeypatch, tmp_path):
    mod = _load_agent(monkeypatch)
    cfg = tmp_path / "knolo-mcp.json"
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_CONFIG": "/tmp/a\x00b.json"})
    with pytest.raises(ValueError, match="NUL"):
        mod.mcp_config_path()
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "   "})
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.connection_params(cfg)
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "npx", "KNOLO_MCP_ARGS": "{bad"})
    with pytest.raises(ValueError, match="valid JSON"):
        mod.connection_params(cfg)
    monkeypatch.setattr(mod.os, "environ", {"KNOLO_MCP_COMMAND": "npx", "KNOLO_MCP_ARGS": r'["ok", "bad\u0000"]'})
    with pytest.raises(ValueError, match="NUL"):
        mod.connection_params(cfg)
