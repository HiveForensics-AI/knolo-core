"""Stdio MCP server settings for Haystack.

The host owns the model. Importing this module does not connect and does
not call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from haystack_integrations.tools.mcp import MCPToolset, StdioServerInfo

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    if "\x00" in raw:
        raise ValueError("KNOLO_MCP_CONFIG must not contain NUL bytes.")
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_args() -> list[str]:
    raw = os.environ.get("KNOLO_MCP_ARGS")
    if raw is None:
        return ["-y", PUBLISHED_PACKAGE]
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("KNOLO_MCP_ARGS must be valid JSON.") from exc
    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    if any("\x00" in item for item in parsed):
        raise ValueError("KNOLO_MCP_ARGS items must not contain NUL bytes.")
    return list(parsed)


def knolo_toolset(config: Path) -> MCPToolset:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx").strip()
    if not command or "\x00" in command:
        raise ValueError("KNOLO_MCP_COMMAND must be a non-empty string without NUL bytes.")
    return MCPToolset(
        server_info=StdioServerInfo(
            command=command,
            args=[*server_args(), "--config", str(config)],
        ),
        connection_timeout=60,
        invocation_timeout=60,
        eager_connect=True,
    )
