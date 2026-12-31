"""Retrieve receipt-linked excerpts from a pinned local Knolo image."""

import asyncio
import os
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from promptflow.core import tool

RECEIPT_FIELDS = ("imageId", "receiptId", "stateRoot", "planRoot", "resultRoot")
HIT_LIMIT = 4


async def _search(query: str, config: Path) -> dict:
    server = StdioServerParameters(command="knolo-mcp", args=["--config", str(config)])
    # Prompt flow captures stderr in a stream without a subprocess file descriptor.
    with open(os.devnull, "w") as errlog:
        async with asyncio.timeout(20), stdio_client(server, errlog=errlog) as (reader, writer):
            async with ClientSession(reader, writer) as session:
                await session.initialize()
                response = await session.call_tool(
                    "knolo_search", {"query": query, "limit": HIT_LIMIT}
                )
    if response.isError:
        raise ValueError("Knolo declined the search.")
    return response.structuredContent


def _records(payload: dict) -> list[dict]:
    """Only expose excerpts with matching receipt metadata from this search."""
    if not isinstance(payload, dict) or payload.get("version") != 1:
        raise ValueError("Expected a Knolo v1 search result.")
    hits, receipts = payload.get("hits"), payload.get("receipts")
    if not isinstance(hits, list) or not isinstance(receipts, list):
        raise ValueError("Malformed Knolo search result.")
    if not hits:
        raise ValueError("No matching Knolo evidence.")
    if len(hits) > HIT_LIMIT:
        raise ValueError("Knolo returned more hits than requested.")

    records = []
    fields = (*RECEIPT_FIELDS, "objectId", "excerpt")
    for hit in hits:
        if not isinstance(hit, dict) or not all(
            isinstance(hit.get(key), str) and hit[key].strip() for key in fields
        ):
            raise ValueError("Incomplete Knolo evidence.")
        if not any(
            isinstance(receipt, dict)
            and all(receipt.get(key) == hit[key] for key in RECEIPT_FIELDS)
            for receipt in receipts
        ):
            raise ValueError("No matching receipt for a Knolo hit.")
        records.append({key: hit[key] for key in fields})
    return records


@tool
def lookup(query: str) -> list:
    """Return excerpts with receipt references for downstream flow nodes."""
    query = query.strip()
    if not query:
        raise ValueError("Enter a nonempty Knolo search.")
    config = Path(os.environ.get("KNOLO_MCP_CONFIG", ""))
    if not config.is_absolute() or not config.is_file():
        raise ValueError("Set KNOLO_MCP_CONFIG to an absolute path to a config file.")
    try:
        payload = asyncio.run(_search(query, config))
    except TimeoutError as exc:
        raise ValueError("The local Knolo search timed out.") from exc
    except (OSError, ExceptionGroup) as exc:
        raise ValueError("Check the local knolo-mcp executable and image pins.") from exc
    return _records(payload)
