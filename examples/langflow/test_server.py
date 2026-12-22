from __future__ import annotations

import importlib.util
from pathlib import Path
import pytest

_SPEC = importlib.util.spec_from_file_location(
    "langflow_server_mod", Path(__file__).with_name("server.py")
)
assert _SPEC is not None and _SPEC.loader is not None
server = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(server)


def test_langflow_server_rejects_malformed_env_and_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KNOLO_MCP_ARGS", "not-json")
    with pytest.raises(ValueError, match="valid JSON"):
        server.server_args()

    monkeypatch.setenv("KNOLO_MCP_ARGS", '["-y", "a\\u0000b"]')
    with pytest.raises(ValueError, match="NUL"):
        server.server_args()

    monkeypatch.delenv("KNOLO_MCP_ARGS", raising=False)
    monkeypatch.setenv("KNOLO_MCP_COMMAND", "   ")
    with pytest.raises(ValueError, match="KNOLO_MCP_COMMAND"):
        server.command_args(Path("/tmp/knolo-mcp.json"))

    monkeypatch.delenv("KNOLO_MCP_COMMAND", raising=False)
    with pytest.raises(ValueError, match="absolute Path"):
        server.command_args(Path("relative/knolo-mcp.json"))

    cmd, args = server.command_args(Path("/tmp/knolo-mcp.json"))
    assert cmd == server.PUBLISHED_COMMAND
    assert args[-2:] == ["--config", "/tmp/knolo-mcp.json"]
