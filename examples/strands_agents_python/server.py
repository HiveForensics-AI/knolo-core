"""Stdio MCP client settings for the Strands Agents Python SDK.

The host owns the model. Importing this module does not connect and does
not call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from mcp import StdioServerParameters, stdio_client
from strands import Agent
from strands.tools.mcp import MCPClient

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.7"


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


def knolo_client(config: Path | None = None) -> MCPClient:
    resolved = mcp_config_path() if config is None else config
    if resolved is None or not resolved.is_absolute():
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    args = [*server_args(), "--config", str(resolved)]
    return MCPClient(
        lambda: stdio_client(
            StdioServerParameters(command=command, args=args)
        ),
        startup_timeout=60,
    )


def knolo_agent(config: Path | None = None) -> Agent:
    return Agent(tools=[knolo_client(config)])
