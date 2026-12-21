"""BeeAI agent that loads the Knolo MCP server as tools.

BeeAI turns an MCP client into ``MCPTool`` instances with
``MCPTool.from_client``, so the Knolo stdio server plugs in through the
plain ``mcp`` client. This module builds the tools; it does not call a model
on import. Choose a model to actually run the agent.

    python examples/beeai/beeai_agent.py

BeeAI owns the model. Knolo stays a read-only tool server.
"""

from __future__ import annotations

import asyncio

from beeai_framework.tools.mcp import MCPTool
from mcp import StdioServerParameters, stdio_client

import server


def server_parameters(config_path) -> StdioServerParameters:
    command, args = server.command_args(config_path)
    return StdioServerParameters(command=command, args=args)


async def load_tools(config_path) -> list:
    """Return one BeeAI MCPTool per Knolo tool.

    A fresh stdio client each call keeps the session single-use, which the
    MCP client expects.
    """
    client = stdio_client(server_parameters(config_path))
    return await MCPTool.from_client(client)


def main() -> int:
    config_path = server.mcp_config_path()
    if config_path is None:
        print("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
        return 2
    tools = asyncio.run(load_tools(config_path))
    for tool in tools:
        print(tool.name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
