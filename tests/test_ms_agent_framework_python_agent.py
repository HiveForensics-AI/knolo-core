from __future__ import annotations

import importlib.util
import json
import sys
import types
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
AGENT_PATH = REPO_ROOT / "examples" / "microsoft_agent_framework_python" / "agent.py"


def load_agent(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("KNOLO_MCP_CONFIG", raising=False)

    af_mod = types.ModuleType("agent_framework")

    class FakeAgent:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeMCPStdioTool:
        def __init__(self, **kwargs):
            self.kwargs = kwargs
            self.command = kwargs.get("command")
            self.args = kwargs.get("args")

    af_mod.Agent = FakeAgent
    af_mod.MCPStdioTool = FakeMCPStdioTool
    monkeypatch.setitem(sys.modules, "agent_framework", af_mod)

    spec = importlib.util.spec_from_file_location("test_ms_af_agent", AGENT_PATH)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_knolo_tool_and_server_command_reject_relative_config_and_blank_command(
    monkeypatch, tmp_path
):
    mod = load_agent(monkeypatch)
    abs_cfg = tmp_path / "knolo-mcp.json"

    with pytest.raises(ValueError, match="absolute"):
        mod.knolo_tool(Path("relative/knolo-mcp.json"))

    monkeypatch.setenv("KNOLO_MCP_COMMAND", "   ")
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.server_command()
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        mod.knolo_tool(abs_cfg)


def test_server_command_and_knolo_tool_deduplicate_config_flags(monkeypatch, tmp_path):
    mod = load_agent(monkeypatch)
    abs_cfg = tmp_path / "knolo-mcp.json"

    monkeypatch.setenv("KNOLO_MCP_COMMAND", "node")
    monkeypatch.setenv(
        "KNOLO_MCP_ARGS",
        json.dumps(["server.mjs", "--config", "/old/a.json", "--config=/old/b.json"]),
    )
    cmd, args = mod.server_command()
    assert cmd == "node"
    assert args == ["server.mjs"]

    tool = mod.knolo_tool(abs_cfg)
    assert tool.args == ["server.mjs", "--config", str(abs_cfg)]

    for bad_args in (
        ["server.mjs", "--config"],
        ["server.mjs", "--config", "--other"],
        ["server.mjs", "--config="],
        ["server.mjs", "--config=   "],
    ):
        monkeypatch.setenv("KNOLO_MCP_ARGS", json.dumps(bad_args))
        with pytest.raises(ValueError, match="--config"):
            mod.server_command()
