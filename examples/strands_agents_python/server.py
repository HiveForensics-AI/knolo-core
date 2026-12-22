"""Create a local stdio Knolo client for Strands Agents."""
import json
import os
from pathlib import Path

from mcp import StdioServerParameters, stdio_client
from strands.tools.mcp import MCPClient


def knolo_client() -> MCPClient:
    config = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not config or not Path(config).is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    args = json.loads(os.environ.get("KNOLO_MCP_ARGS", '["-y", "@knolo/mcp@0.2.6"]'))
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    params = StdioServerParameters(
        command=os.environ.get("KNOLO_MCP_COMMAND", "npx"),
        args=[*args, "--config", config],
    )
    return MCPClient(lambda: stdio_client(params), startup_timeout=60)
