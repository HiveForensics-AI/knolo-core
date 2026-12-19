"""Read a pinned Knolo image from a Rasa custom action over local stdio."""

from __future__ import annotations

import json
import os
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from rasa_sdk import Action, Tracker
from rasa_sdk.executor import CollectingDispatcher

SERVER = Path(__file__).resolve().parent / "node_modules/@knolo/mcp/bin/knolo-mcp.mjs"


def server_parameters() -> StdioServerParameters:
    config = Path(os.environ["KNOLO_MCP_CONFIG"])
    if not config.is_absolute() or not config.is_file():
        raise ValueError("KNOLO_MCP_CONFIG must name an existing absolute path")
    return StdioServerParameters(command="node", args=[str(SERVER), "--config", str(config)])


async def search(query: str) -> dict:
    async with stdio_client(server_parameters()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool("knolo_search", {"query": query, "limit": 3})
            if result.isError:
                raise ValueError("Knolo search failed")
            for block in result.content:
                if block.type == "text":
                    body = json.loads(block.text)
                    if isinstance(body, dict) and isinstance(body.get("hits"), list):
                        return body
            raise ValueError("Unexpected Knolo search response")


class ActionSearchKnolo(Action):
    def name(self) -> str:
        return "action_search_knolo"

    async def run(self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: dict) -> list:
        query = tracker.latest_message.get("text")
        if not isinstance(query, str) or not query.strip() or len(query) > 1000:
            dispatcher.utter_message(text="Please provide a shorter search question.")
            return []
        try:
            body = await search(query.strip())
            hits = body["hits"]
            receipts = body.get("receipts", [])
            receipt = receipts[0].get("receiptId") if receipts else None
            if not hits:
                dispatcher.utter_message(text="No matching knowledge was found.")
            elif not isinstance(receipt, str) or not receipt.startswith("qr_"):
                raise ValueError("Missing search receipt")
            else:
                excerpts = [hit["excerpt"] for hit in hits if isinstance(hit.get("excerpt"), str)]
                if not excerpts:
                    raise ValueError("Missing excerpts")
                dispatcher.utter_message(text="\n".join(excerpts) + f"\nReceipt: {receipt}")
        except (OSError, ValueError, KeyError, TypeError, ExceptionGroup):
            dispatcher.utter_message(text="Knowledge search is unavailable. Please try again later.")
        return []
