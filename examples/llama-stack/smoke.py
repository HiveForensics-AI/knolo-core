"""Model-free SSE smoke for the Knolo MCP bridge used by Llama Stack."""

from __future__ import annotations

import asyncio
import json
import os

from mcp import ClientSession
from mcp.client.sse import sse_client

EXPECTED_TOOLS = {
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
}


def result_body(result: object) -> dict:
    structured = getattr(result, "structuredContent", None)
    if isinstance(structured, dict):
        return structured
    for item in getattr(result, "content", []):
        text = getattr(item, "text", None)
        if isinstance(text, str):
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                continue
            if isinstance(parsed, dict):
                return parsed
    raise AssertionError("knolo_search returned no structured JSON body")


async def run() -> None:
    endpoint = os.environ.get(
        "KNOLO_MCP_SSE_URL", "http://127.0.0.1:8002/sse"
    )
    async with sse_client(endpoint) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            names = {tool.name for tool in listed.tools}
            missing = EXPECTED_TOOLS - names
            if missing:
                raise AssertionError(f"missing Knolo tools: {sorted(missing)}")

            result = await session.call_tool(
                "knolo_search",
                {"query": "enterprise refunds", "limit": 4},
            )
            if getattr(result, "isError", False):
                raise AssertionError(f"knolo_search failed: {result}")
            body = result_body(result)
            hits = body.get("hits")
            receipts = body.get("receipts")
            if not isinstance(hits, list) or not hits:
                raise AssertionError("expected at least one fixture hit")
            if not any(
                "Annual enterprise refunds" in str(hit.get("excerpt", ""))
                for hit in hits
            ):
                raise AssertionError("fixture refund-policy excerpt was not found")
            state_root = hits[0].get("stateRoot")
            if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
                raise AssertionError(f"invalid stateRoot: {state_root!r}")
            if not isinstance(receipts, list) or not receipts:
                raise AssertionError("search did not return a query receipt")
            receipt_id = receipts[0].get("receiptId")
            if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
                raise AssertionError(f"invalid receipt id: {receipt_id!r}")
            print(
                json.dumps(
                    {
                        "tools": sorted(names),
                        "hitCount": len(hits),
                        "stateRoot": state_root,
                        "receiptId": receipt_id,
                        "modelCalled": False,
                    },
                    sort_keys=True,
                )
            )


if __name__ == "__main__":
    asyncio.run(run())
