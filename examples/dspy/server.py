"""Stdio MCP server settings and DSPy tool bridge for Knolo.

The host owns the language model. Importing this module does not start the
server, open a network socket, or call a model.
"""

from __future__ import annotations

import json
import os
from collections.abc import Iterable
from pathlib import Path
from typing import Any, Literal

from mcp import StdioServerParameters

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.7"
DEFAULT_TOOLS = (
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
)
NARROW_TOOLS = (
    "knolo_get",
    "knolo_search",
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
    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def server_parameters(config: Path) -> StdioServerParameters:
    if not isinstance(config, Path):
        raise TypeError("config must be a pathlib.Path.")
    if not config.is_absolute():
        raise ValueError("Knolo MCP config path must be absolute.")
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    return StdioServerParameters(
        command=command,
        args=[*server_args(), "--config", str(config)],
    )


def wrap_mcp_tools(
    session: Any,
    mcp_tools: Iterable[Any],
    *,
    allowed_tools: Iterable[str] | None = None,
    result_mode: Literal["text", "structured"] = "text",
) -> list[Any]:
    """Convert MCP tool definitions into native DSPy tools.

    Pass ``allowed_tools`` (for example ``("knolo_search", "knolo_get")``) to
    expose only a narrower subset of server tools to a DSPy program.
    """
    import dspy

    allowed = set(allowed_tools) if allowed_tools is not None else None
    wrapped: list[Any] = []
    for tool in mcp_tools:
        name = getattr(tool, "name", None)
        if not isinstance(name, str) or not name:
            continue
        if allowed is not None and name not in allowed:
            continue
        wrapped.append(
            dspy.Tool.from_mcp_tool(session, tool, result_mode=result_mode)
        )
    return wrapped
