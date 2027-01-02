"""Stdio MCP server settings for the AutoGen / AG2 example.

The host owns the model. Importing this module does not connect, does not
spawn a subprocess, and does not call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.7"
PUBLISHED_COMMAND = "npx"
PUBLISHED_ARGS = ["-y", PUBLISHED_PACKAGE]
PLACEHOLDER_CONFIG = "/absolute/knolo-mcp.json"
SERVER_NAME = "knolo"
RECEIPT_DISCLAIMER = (
    "A receipt is an integrity check; it does not mean a claim is proven."
)
AGENT_INSTRUCTIONS = (
    "Answer from knolo_search and knolo_get results. Include each receipt id "
    "and object id in the reply. "
    + RECEIPT_DISCLAIMER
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
        return list(PUBLISHED_ARGS)
    parsed = json.loads(raw)
    if not isinstance(parsed, list) or not all(
        isinstance(item, str) for item in parsed
    ):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def command_args(config: Path) -> tuple[str, list[str]]:
    if not config.is_absolute():
        raise ValueError("Knolo MCP config path must be absolute.")
    command = os.environ.get("KNOLO_MCP_COMMAND", PUBLISHED_COMMAND)
    args = server_args()
    config_text = str(config)
    if "--config" in args:
        index = args.index("--config")
        if index + 1 >= len(args):
            raise ValueError("KNOLO_MCP_ARGS --config is missing a path.")
        updated = list(args)
        updated[index + 1] = config_text
        return command, updated
    return command, [*args, "--config", config_text]


def published_mcp_config() -> dict[str, Any]:
    return {
        "mcpServers": {
            SERVER_NAME: {
                "command": PUBLISHED_COMMAND,
                "args": [*PUBLISHED_ARGS, "--config", PLACEHOLDER_CONFIG],
            }
        }
    }


def stdio_params_dict(config: Path) -> dict[str, Any]:
    command, args = command_args(config)
    return {
        "command": command,
        "args": args,
    }


def autogen_stdio_params(config: Path | None = None) -> Any:
    """Build autogen_ext.tools.mcp.StdioServerParams for a pinned config."""
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    from autogen_ext.tools.mcp import StdioServerParams

    params = stdio_params_dict(resolved)
    return StdioServerParams(command=params["command"], args=params["args"])
