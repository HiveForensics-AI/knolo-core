"""FastMCP (Python) stdio client for a pinned Knolo Knowledge Image.

Uses FastMCP's `Client` with `StdioTransport` to launch `@knolo/mcp@0.2.6`
locally, verify mounted image pins, execute read-only `knolo_search` queries,
and return the query receipt identifier for downstream audit verification.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def build_fastmcp_stdio_config(knolo_config_path: str) -> dict[str, Any]:
    """Return a FastMCP multi-server config dictionary targeting @knolo/mcp@0.2.6."""
    cfg = Path(knolo_config_path)
    if not cfg.is_absolute():
        raise ValueError("knolo_config_path must be absolute so @knolo/mcp fails closed")
    return {
        "mcpServers": {
            "knolo": {
                "command": "npx",
                "args": ["-y", "@knolo/mcp@0.2.6", "--config", str(cfg)],
            }
        }
    }


async def query_pinned_image(
    knolo_config_path: str, image_id: str, query: str, limit: int = 3
) -> dict[str, Any]:
    """Open a FastMCP stdio session, verify pin health, and run knolo_search."""
    from fastmcp import Client

    client_config = build_fastmcp_stdio_config(knolo_config_path)
    async with Client(client_config) as client:
        tools = await client.list_tools()
        tool_names = sorted(t.name for t in tools)
        verify_res = await client.call_tool("knolo_verify", {"imageId": image_id})
        search_res = await client.call_tool(
            "knolo_search",
            {"imageId": image_id, "query": query, "limit": limit},
        )
        raw_text = "\n".join(getattr(block, "text", "") for block in search_res)
        match = RECEIPT_RE.search(raw_text)
        return {
            "tools": tool_names,
            "verified": bool(verify_res),
            "receiptId": match.group(0) if match else None,
            "resultText": raw_text,
        }


if __name__ == "__main__":
    cfg_path = os.environ["KNOLO_MCP_CONFIG"]
    img_id = os.environ.get("KNOLO_IMAGE_ID", "glama-demo")
    q = os.environ.get("KNOLO_QUERY", "policy")
    print(json.dumps(asyncio.run(query_pinned_image(cfg_path, img_id, q)), indent=2))
