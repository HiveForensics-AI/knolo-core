"""Stdio MCP server settings for Strands Agents.

The host owns the model. Importing this module does not connect and does
not call a model.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
import json
import os
from pathlib import Path

from mcp import StdioServerParameters
from mcp.client.stdio import stdio_client
from strands.tools.mcp import MCPClient

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.5"


def mcp_config_path(env: Mapping[str, str] | None = None) -> Path | None:
    source = os.environ if env is None else env
    raw = source.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_args(env: Mapping[str, str] | None = None) -> list[str]:
    source = os.environ if env is None else env
    raw = source.get("KNOLO_MCP_ARGS")
    if raw is None:
        return ["-y", PUBLISHED_PACKAGE]
    parsed = json.loads(raw)
    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def server_parameters(
    config: Path,
    *,
    env: Mapping[str, str] | None = None,
) -> StdioServerParameters:
    if not config.is_absolute():
        raise ValueError("config must be an absolute path.")
    source = os.environ if env is None else env
    command = source.get("KNOLO_MCP_COMMAND", "npx")
    return StdioServerParameters(
        command=command,
        args=[*server_args(source), "--config", str(config)],
    )


def mcp_client(
    config: Path,
    *,
    allowed_tools: Sequence[str] | None = None,
    prefix: str | None = None,
    startup_timeout: int = 60,
) -> MCPClient:
    params = server_parameters(config)
    tool_filters = None
    if allowed_tools is not None:
        names = [name for name in allowed_tools if isinstance(name, str) and name]
        if not names or len(names) != len(allowed_tools):
            raise ValueError("allowed_tools must be a non-empty sequence of tool names.")
        tool_filters = {"allowed": names}
    if prefix is not None and (not isinstance(prefix, str) or not prefix.strip()):
        raise ValueError("prefix must be a non-empty string when set.")
    return MCPClient(
        lambda: stdio_client(params),
        startup_timeout=startup_timeout,
        tool_filters=tool_filters,
        prefix=prefix,
    )
