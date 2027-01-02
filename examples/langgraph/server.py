"""Stdio MCP server settings for LangGraph.

The host owns the model. Importing this module does not connect and does
not call a model.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain_mcp_adapters.sessions import StdioConnection

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.7"
SHA256_HEX = re.compile(r"[0-9a-f]{64}")
STATE_ROOT = re.compile(r"sha256-[0-9a-f]{64}")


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


def pinned_mounts(config_path: Path) -> list[dict]:
    """Return the digest pins from the config, or fail closed.

    Every mount must pin the image bytes (``sha256``) and the V5 state
    root (``stateRoot``) before any tool runs. A mount without both pins
    is rejected here instead of being searched unverified.
    """
    config = json.loads(config_path.read_text(encoding="utf-8"))
    mounts = config.get("mounts") if isinstance(config, dict) else None
    if not isinstance(mounts, list) or not mounts:
        raise ValueError("knolo-mcp config must list at least one mount.")
    pins = []
    for mount in mounts:
        if not isinstance(mount, dict):
            raise ValueError("knolo-mcp mount must be an object.")
        sha256 = mount.get("sha256")
        state_root = mount.get("stateRoot")
        if not isinstance(sha256, str) or not SHA256_HEX.fullmatch(sha256):
            raise ValueError("knolo-mcp mount must pin a sha256 digest.")
        if not isinstance(state_root, str) or not STATE_ROOT.fullmatch(state_root):
            raise ValueError("knolo-mcp mount must pin a sha256- stateRoot.")
        pins.append(
            {"id": mount.get("id"), "sha256": sha256, "stateRoot": state_root}
        )
    return pins


def knolo_client(config: Path | None = None) -> MultiServerMCPClient:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    pinned_mounts(resolved)
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    connection: StdioConnection = {
        "transport": "stdio",
        "command": command,
        "args": [*server_args(), "--config", str(resolved)],
    }
    # Tool errors raise instead of becoming a model-visible message, so a
    # failed audit or pin check can never be read as an empty result.
    return MultiServerMCPClient({"knolo": connection}, handle_tool_errors=False)
