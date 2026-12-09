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

import chainlit as cl
from mcp import Client, StdioServerParameters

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


async def _client(path) -> Client:
    command, args = server.command_args(path)
    return Client(StdioServerParameters(command=command, args=args))


@cl.on_chat_start
async def start() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        await cl.Message(
            content="Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        ).send()
        return
    client = await _client(config_path)
    await client.__aenter__()
    cl.user_session.set("knolo", client)
    listed = await client.list_tools()
    names = sorted(tool.name for tool in listed.tools)
    cl.user_session.set("tools", names)
    await cl.Message(content="Knolo tools: " + ", ".join(names)).send()


@cl.on_message
async def on_message(message: cl.Message) -> None:
    client = cl.user_session.get("knolo")
    if client is None:
        await cl.Message(content="Knolo MCP server is not connected.").send()
        return
    result = await client.call_tool(
        "knolo_search",
        {"query": message.content, "limit": 4},
    )
    await cl.Message(content=_result_text(result)).send()


@cl.on_chat_end
async def end() -> None:
    client = cl.user_session.get("knolo")
    if client is not None:
        await client.__aexit__(None, None, None)
