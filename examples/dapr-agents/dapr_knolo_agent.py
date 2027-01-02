"""Dapr Agents MCP stdio bridge for a pinned Knolo Knowledge Image.

Connects a Dapr Agents MCPClient to `@knolo/mcp@0.2.6` over stdio so agents
can query pinned `.v5` Knowledge Images with fail-closed policy enforcement
and audit receipts written locally.
"""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
from typing import Any


def load_knolo_mcp_server_spec(config_file: Path | None = None) -> dict[str, Any]:
    """Load and validate the pinned Knolo stdio server entry from mcp_config.json."""
    path = config_file or (Path(__file__).resolve().parent / "mcp_config.json")
    raw = json.loads(path.read_text(encoding="utf-8"))
    server = raw.get("mcpServers", {}).get("knolo")
    if not isinstance(server, dict) or server.get("command") != "npx":
        raise ValueError("mcp_config.json must define mcpServers.knolo with command 'npx'")
    args = server.get("args")
    if not isinstance(args, list) or "@knolo/mcp@0.2.6" not in args:
        raise ValueError("mcpServers.knolo.args must pin @knolo/mcp@0.2.6")
    return server


def build_dapr_stdio_params(knolo_config_path: str) -> dict[str, Any]:
    """Build Dapr Agents MCPClient stdio connection parameters."""
    resolved = Path(knolo_config_path)
    if not resolved.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path so Knolo fails closed")
    return {
        "server_name": "knolo",
        "command": "npx",
        "args": ["-y", "@knolo/mcp@0.2.6", "--config", str(resolved)],
    }


async def run_dapr_agent_demo(query: str) -> Any:
    """Attach Knolo MCP tools to a Dapr Agent and execute one grounded lookup."""
    from dapr_agents import Agent
    from dapr_agents.tool.mcp import MCPClient

    knolo_cfg = os.environ.get("KNOLO_MCP_CONFIG", "")
    params = build_dapr_stdio_params(knolo_cfg)

    client = MCPClient()
    await client.connect_stdio(
        server_name=params["server_name"],
        command=params["command"],
        args=params["args"],
    )
    try:
        tools = client.get_all_tools()
        agent = Agent(
            name="knolo-dapr-reviewer",
            role="Evidence Reviewer",
            goal="Answer queries strictly from pinned Knolo Knowledge Images and report receipt IDs.",
            tools=tools,
        )
        return await agent.run(query)
    finally:
        await client.close()


if __name__ == "__main__":
    sample_query = os.environ.get("KNOLO_QUERY", "Check policy rules and cite receipt ID")
    print(asyncio.run(run_dapr_agent_demo(sample_query)))
