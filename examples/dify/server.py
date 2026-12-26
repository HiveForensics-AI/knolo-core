"""Stdio MCP server settings for the Dify example.

The host owns the model. Importing this module does not connect and does
not call a model. Dify's built-in client accepts an http or https URL, so
this module does not open a port.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
PUBLISHED_COMMAND = "npx"
PUBLISHED_ARGS = ["-y", PUBLISHED_PACKAGE]
PLACEHOLDER_CONFIG = "/absolute/knolo-mcp.json"
SERVER_NAME = "knolo"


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
        return list(PUBLISHED_ARGS)
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as error:
        raise ValueError("KNOLO_MCP_ARGS must be valid JSON.") from error
    if not isinstance(parsed, list) or not all(
        isinstance(item, str) and "\x00" not in item for item in parsed
    ):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings without NUL bytes.")
    return list(parsed)


def command_args(config: Path) -> tuple[str, list[str]]:
    if not isinstance(config, Path) or not config.is_absolute() or "\x00" in str(config):
        raise ValueError("config must be an absolute Path without NUL bytes.")
    command = os.environ.get("KNOLO_MCP_COMMAND", PUBLISHED_COMMAND).strip()
    if not command or "\x00" in command:
        raise ValueError("KNOLO_MCP_COMMAND must be a non-empty string without NUL bytes.")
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


def published_mcp_config() -> dict:
    return {
        "mcpServers": {
            SERVER_NAME: {
                "command": PUBLISHED_COMMAND,
                "args": [*PUBLISHED_ARGS, "--config", PLACEHOLDER_CONFIG],
            }
        }
    }
