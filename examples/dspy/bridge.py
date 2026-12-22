"""Read-only DSPy tools backed by a local Knolo MCP process."""
import json
import os
from pathlib import Path

import dspy
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

READ_ONLY = {"knolo_search", "knolo_get", "knolo_verify", "knolo_status"}


def server_params():
    config = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not config or not Path(config).is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path")
    args = json.loads(os.environ.get("KNOLO_MCP_ARGS", '["-y", "@knolo/mcp@0.2.6"]'))
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings")
    return StdioServerParameters(
        command=os.environ.get("KNOLO_MCP_COMMAND", "npx"),
        args=[*args, "--config", config],
    )


async def discover_tools(session):
    definitions = (await session.list_tools()).tools
    return {
        tool.name: dspy.Tool.from_mcp_tool(session, tool)
        for tool in definitions
        if tool.name in READ_ONLY
    }


async def run_with_tools(operation):
    async with stdio_client(server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await discover_tools(session)
            return await operation(tools)
