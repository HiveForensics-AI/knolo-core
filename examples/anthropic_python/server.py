"""Stdio MCP server settings and Anthropic SDK tool wiring for Knolo.

The host owns the Claude model. Importing this module does not start the
server and does not call the Anthropic API.
"""

from __future__ import annotations

import json
import os
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from anthropic.lib.tools import BetaAsyncFunctionTool
from anthropic.lib.tools.mcp import async_mcp_tool
from mcp import ClientSession, StdioServerParameters
from mcp import types as mcp_types

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.5"

SYSTEM_PROMPT = (
    "Answer from knolo_search and knolo_get only. Include each receipt id in "
    "the reply. A receipt means the image pin and policy check ran. It does "
    "not mean a claim is proven. Do not invent passages."
)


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


def server_params(config: Path | None = None) -> StdioServerParameters:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    return StdioServerParameters(
        command=command,
        args=[*server_args(), "--config", str(resolved)],
    )


def build_anthropic_tools(
    tools: Sequence[mcp_types.Tool],
    session: ClientSession,
) -> list[BetaAsyncFunctionTool[Any]]:
    """Wrap Knolo MCP tools with Anthropic's official async_mcp_tool helper."""
    return [async_mcp_tool(tool, session) for tool in tools]
