"""Chainlit app that mounts the Knolo MCP server.

Run with :code:`chainlit run examples/chainlit/chainlit_app.py`. The app
opens the stdio MCP server, lists its tools once, and answers a message by
calling ``knolo_search``. It does not call a model: the reply is the search
result the server returned, so the example stays deterministic and needs no
API key. A real deployment passes the tool list to a model; Knolo stays the
same.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import chainlit as cl
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

import server


def _result_text(result: object) -> str:
    structured = getattr(result, "structured_content", None)
    if structured is None:
        structured = getattr(result, "structuredContent", None)
    if isinstance(structured, dict):
        return json.dumps(structured, indent=2)
    content = getattr(result, "content", None)
    if isinstance(content, list) and content:
        text = getattr(content[0], "text", None)
        if isinstance(text, str):
            return text
    return json.dumps(result, default=str)


@asynccontextmanager
async def _client(path: Path) -> AsyncIterator[ClientSession]:
    command, args = server.command_args(path)
    params = StdioServerParameters(command=command, args=args)
    async with stdio_client(params) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            yield session


@cl.on_chat_start
async def start() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        await cl.Message(content="Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.").send()
        return
    async with _client(config_path) as session:
        listed = await session.list_tools()
    names = sorted(tool.name for tool in listed.tools)
    await cl.Message(content="Knolo tools: " + ", ".join(names)).send()


@cl.on_message
async def on_message(message: cl.Message) -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        await cl.Message(content="Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.").send()
        return
    async with _client(config_path) as session:
        result = await session.call_tool("knolo_search", {"query": message.content, "limit": 4})
    await cl.Message(content=_result_text(result)).send()
