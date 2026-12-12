"""mcp-agent application that mounts the Knolo MCP server.

mcp-agent manages the lifecycle of MCP server connections from its config
(`mcp.servers` in mcp_agent.config.yaml), so the Knolo stdio server plugs in
as one entry. The app lists tools locally without a model or a provider key.

    python examples/mcp_agent/mcp_agent_app.py

mcp-agent owns the model. Knolo stays a read-only tool server.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from mcp_agent.app import MCPApp
from mcp_agent.agents.agent import Agent
from mcp_agent.mcp.mcp_aggregator import MCPAggregator


async def list_tools(server_name: str) -> list:
    """Return the Knolo tools mcp-agent discovered through its aggregator."""
    async with MCPAggregator(server_names=[server_name]) as aggregator:
        result = await aggregator.list_tools()
        return result.tools


async def main() -> None:
    config = Path(__file__).resolve().with_name("mcp_agent.config.yaml")
    app = MCPApp(name="knolo_app", settings=str(config))
    async with app.run():
        agent = Agent(
            name="knolo",
            instruction=(
                "Answer from the Knolo knowledge image tools. A receipt proves "
                "integrity, not that a claim is true."
            ),
            server_names=["knolo"],
        )
        async with agent:
            tools = await agent.list_tools()
            for tool in tools.tools:
                print(tool.name)


if __name__ == "__main__":
    asyncio.run(main())
