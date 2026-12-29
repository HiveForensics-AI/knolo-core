"""Stdio MCP server configuration helpers for marimo.

The host owns the model. Importing this module does not start a subprocess,
connect to an MCP server, read an API key, or call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from marimo._config.config import parse_config
from marimo._config.config_schema import MCPConfig, MCPServerStdioConfig
from marimo._config.reader import read_marimo_config

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
SERVER_NAME = "knolo"


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_command() -> str:
    raw = os.environ.get("KNOLO_MCP_COMMAND", "npx").strip()
    if not raw:
        raise ValueError("KNOLO_MCP_COMMAND must not be empty.")
    return raw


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


def resolve_config_path(config: Path | None = None) -> Path:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    if not resolved.is_absolute():
        raise ValueError("config path must be absolute.")
    return resolved


def stdio_server_config(config: Path | None = None) -> MCPServerStdioConfig:
    resolved = resolve_config_path(config)
    return MCPServerStdioConfig(
        command=server_command(),
        args=[*server_args(), "--config", str(resolved)],
    )


def marimo_mcp_config(
    config: Path | None = None,
    server_name: str = SERVER_NAME,
) -> MCPConfig:
    return MCPConfig(mcpServers={server_name: stdio_server_config(config)})


def render_marimo_toml(
    config: Path | None = None,
    server_name: str = SERVER_NAME,
) -> str:
    server_cfg = stdio_server_config(config)
    args = list(server_cfg.args) if isinstance(server_cfg.args, list) else []
    encoded_command = json.dumps(server_cfg.command)
    encoded_args = ", ".join(json.dumps(item) for item in args)
    return (
        f"[mcp.mcpServers.{server_name}]\n"
        f"command = {encoded_command}\n"
        f"args = [{encoded_args}]\n"
    )


def load_marimo_toml_mcp_config(toml_path: Path) -> MCPConfig:
    raw = read_marimo_config(str(toml_path))
    parsed = parse_config(raw)
    if parsed.mcp is None:
        raise ValueError(f"{toml_path} does not define an [mcp] section.")
    return parsed.mcp


def namespaced_tool_name(tool: str, server_name: str = SERVER_NAME) -> str:
    return f"mcp_{server_name}_{tool}"
