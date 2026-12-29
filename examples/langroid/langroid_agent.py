"""Langroid agent that mounts the Knolo MCP server.

Langroid turns MCP tools into ``ToolMessage`` subclasses through a FastMCP
stdio transport, so the Knolo server plugs in without a custom client. This
module builds the tools; it does not call a model on import. Set an API key
for the model you choose to actually run it.

    python examples/langroid/langroid_agent.py

Langroid owns the model. Knolo stays a read-only tool server.
"""

from __future__ import annotations

import asyncio

from fastmcp.client.transports import StdioTransport
from langroid.agent.tools.mcp import get_tools_async

import server


def transport(config_path) -> StdioTransport:
    command, args = server.command_args(config_path)
    return StdioTransport(command=command, args=args)


async def load_tools(config_path) -> list[type]:
    """Return one Langroid ToolMessage subclass per Knolo tool.

    A fresh transport each call keeps stdio sessions single-use, which
    Langroid recommends for FastMCP stdio transports.
    """
    return await get_tools_async(transport(config_path))


def main() -> int:
    config_path = server.mcp_config_path()
    if config_path is None:
        print("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
        return 2
    tools = asyncio.run(load_tools(config_path))
    for tool in tools:
        print(tool.__name__)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
