"""Create a Semantic Kernel plugin for the local @knolo/mcp stdio server."""

from __future__ import annotations

import os
from pathlib import Path

from semantic_kernel.connectors.mcp import MCPStdioPlugin

REPO_ROOT = Path(__file__).resolve().parents[2]
MCP_BIN = REPO_ROOT / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"


def knolo_plugin(
    config_path: str | None = None, name: str = "knolo"
) -> MCPStdioPlugin:
    """Build an MCPStdioPlugin that spawns the workspace knolo-mcp server.

    The server is read-only and never calls a model. A missing config path
    fails closed inside the server process.
    """
    config = config_path or os.environ.get("KNOLO_MCP_CONFIG")
    if not config:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    return MCPStdioPlugin(
        name=name,
        description="Read-only search over a pinned local Knolo Knowledge Image.",
        command="node",
        args=[str(MCP_BIN), "--config", config],
    )
