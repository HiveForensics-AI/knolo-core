"""Read-only Knolo search for a Rasa custom action server."""
from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from rasa_sdk import Action, Tracker
from rasa_sdk.executor import CollectingDispatcher


def server_parameters() -> StdioServerParameters:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw or not Path(raw).is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path")
    args = json.loads(os.environ.get("KNOLO_MCP_ARGS", '["-y", "@knolo/mcp@0.2.6"]'))
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings")
    return StdioServerParameters(
        command=os.environ.get("KNOLO_MCP_COMMAND", "npx"),
        args=[*args, "--config", raw],
    )


async def search(query: str) -> dict:
    """Call only the read-only search tool and close the process afterwards."""
    async with stdio_client(server_parameters()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool("knolo_search", {"query": query, "limit": 3})
    if result.isError:
        raise ValueError("Knolo search failed")
    body = result.structuredContent
    if not isinstance(body, dict):
        texts = [part.text for part in result.content if part.type == "text"]
        if len(texts) != 1:
            raise ValueError("Unexpected search response")
        body = json.loads(texts[0])
    if not isinstance(body, dict) or not isinstance(body.get("hits"), list):
        raise ValueError("Unexpected search response")
    return body


def format_hits(body: dict) -> str:
    hits = body["hits"]
    if not hits:
        return "I couldn’t find a matching passage. Try a more specific question."
    lines = []
    for hit in hits[:3]:
        if not isinstance(hit, dict):
            continue
        excerpt = hit.get("excerpt")
        object_id = hit.get("objectId")
        if isinstance(excerpt, str) and excerpt and isinstance(object_id, str) and object_id:
            lines.append(f"{excerpt} [{object_id}]")
    if not lines:
        raise ValueError("No usable passages")
    receipts = body.get("receipts")
    if isinstance(receipts, list) and receipts and isinstance(receipts[0], dict):
        receipt_id = receipts[0].get("receiptId")
        if isinstance(receipt_id, str) and receipt_id:
            lines.append(f"Query receipt: {receipt_id}")
    return "\n".join(lines)


class ActionKnoloSearch(Action):
    def name(self) -> str:
        return "action_knolo_search"

    async def run(self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: dict) -> list:
        query = (tracker.latest_message or {}).get("text")
        if not isinstance(query, str) or not query.strip():
            dispatcher.utter_message(text="What would you like me to look up?")
            return []
        try:
            body = await asyncio.wait_for(search(query.strip()[:512]), timeout=30)
            response = format_hits(body)
        except Exception:
            # Do not expose local paths, process output, or policy details to chat.
            response = "I couldn’t look that up right now. Please try again later."
        dispatcher.utter_message(text=response)
        return []
