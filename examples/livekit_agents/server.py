"""Stdio MCP server settings for LiveKit Agents.

The host owns the model and voice/agent session. Importing this module does
not connect and does not call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from livekit.agents import mcp

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.5"
DEFAULT_TIMEOUT_SECONDS = 15.0


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_args() -> list[str]:
    raw = os.environ.get("KNOLO_MCP_ARGS")
    if raw is None:
        return ["-y", PUBLISHED_PACKAGE]
    parsed = json.loads(raw)
    if not isinstance(parsed, list) or not all(
        isinstance(item, str) for item in parsed
    ):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def knolo_mcp_server(
    config: Path | None = None,
    *,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
) -> mcp.MCPServerStdio:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    if not resolved.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    return mcp.MCPServerStdio(
        command=command,
        args=[*server_args(), "--config", str(resolved)],
        client_session_timeout_seconds=timeout_seconds,
    )
