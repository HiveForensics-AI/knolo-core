from __future__ import annotations

import importlib.util
import json
import sys
import types
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
AGENT_PATH = REPO_ROOT / "examples" / "google_adk_python" / "agent.py"


def load_agent(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("KNOLO_MCP_CONFIG", raising=False)

    google_mod = types.ModuleType("google")
    adk_mod = types.ModuleType("google.adk")
    agents_mod = types.ModuleType("google.adk.agents")
    llm_mod = types.ModuleType("google.adk.agents.llm_agent")
    tools_mod = types.ModuleType("google.adk.tools")
    mcp_tool_mod = types.ModuleType("google.adk.tools.mcp_tool")
    sess_mod = types.ModuleType("google.adk.tools.mcp_tool.mcp_session_manager")
    toolset_mod = types.ModuleType("google.adk.tools.mcp_tool.mcp_toolset")
    mcp_mod = types.ModuleType("mcp")

    class FakeLlmAgent:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeStdioServerParameters:
        def __init__(self, command, args):
            self.command = command
            self.args = args

    class FakeStdioConnectionParams:
        def __init__(self, server_params, timeout=None):
            self.server_params = server_params
            self.timeout = timeout

    class FakeMcpToolset:
        def __init__(self, connection_params):
            self.connection_params = connection_params

    llm_mod.LlmAgent = FakeLlmAgent
    sess_mod.StdioConnectionParams = FakeStdioConnectionParams
    toolset_mod.McpToolset = FakeMcpToolset
    mcp_mod.StdioServerParameters = FakeStdioServerParameters

    stubs = {
        "google": google_mod,
        "google.adk": adk_mod,
        "google.adk.agents": agents_mod,
        "google.adk.agents.llm_agent": llm_mod,
        "google.adk.tools": tools_mod,
        "google.adk.tools.mcp_tool": mcp_tool_mod,
        "google.adk.tools.mcp_tool.mcp_session_manager": sess_mod,
        "google.adk.tools.mcp_tool.mcp_toolset": toolset_mod,
        "mcp": mcp_mod,
    }
    for name, mod in stubs.items():
        monkeypatch.setitem(sys.modules, name, mod)

    spec = importlib.util.spec_from_file_location("test_google_adk_agent", AGENT_PATH)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_connection_params_rejects_relative_config_and_blank_command(monkeypatch, tmp_path):
    mod = load_agent(monkeypatch)
    abs_cfg = tmp_path / "knolo-mcp.json"

    with pytest.raises(ValueError, match="absolute"):
        mod.connection_params(Path("relative/knolo-mcp.json"))

    monkeypatch.setenv("KNOLO_MCP_COMMAND", "   ")
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.connection_params(abs_cfg)


def test_connection_params_deduplicates_config_flags_and_rejects_malformed(monkeypatch, tmp_path):
    mod = load_agent(monkeypatch)
    abs_cfg = tmp_path / "knolo-mcp.json"

    # Existing --config and --config=... must not be duplicated
    monkeypatch.setenv("KNOLO_MCP_COMMAND", "node")
    monkeypatch.setenv(
        "KNOLO_MCP_ARGS",
        json.dumps(["server.mjs", "--config", "/old/a.json", "--config=/old/b.json"]),
    )
    params = mod.connection_params(abs_cfg)
    assert params.server_params.args == ["server.mjs", "--config", str(abs_cfg)]

    # Malformed dangling --config or empty --config= must raise ValueError
    for bad_args in (
        ["server.mjs", "--config"],
        ["server.mjs", "--config", "--other"],
        ["server.mjs", "--config="],
        ["server.mjs", "--config=   "],
    ):
        monkeypatch.setenv("KNOLO_MCP_ARGS", json.dumps(bad_args))
        with pytest.raises(ValueError, match="--config"):
            mod.connection_params(abs_cfg)
