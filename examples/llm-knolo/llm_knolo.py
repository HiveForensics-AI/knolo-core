"""Load knolo:query fragments for the LLM command line."""

import asyncio
import json
import os
from pathlib import Path

import llm
from mcp import Client, StdioServerParameters


def local_file(name: str) -> str:
    path = Path(os.environ.get(name, ""))
    if not path.is_absolute() or not path.is_file():
        raise ValueError(f"Set {name} to an absolute file path")
    return str(path)


async def search(query: str) -> list[llm.Fragment]:
    server = StdioServerParameters(
        command="node",
        args=[local_file("KNOLO_MCP_BIN"), "--config", local_file("KNOLO_MCP_CONFIG")],
    )
    async with Client(server, read_timeout_seconds=15) as client:
        result = await client.call_tool("knolo_search", {"query": query, "limit": 3})
    if result.is_error or not result.structured_content:
        raise ValueError("Knolo search failed. Check the mount, policy and audit directory.")
    hits = result.structured_content["hits"]
    if not hits:
        raise ValueError("Knolo returned no matching evidence")

    fragments = []
    for hit in hits:
        # Limit what leaves the local process. Include attribution in the
        # content because LLM's source field is not part of the model prompt.
        evidence = {
            key: hit[key]
            for key in ("imageId", "objectId", "stateRoot", "receiptId", "excerpt")
        }
        fragments.append(
            llm.Fragment(
                json.dumps(evidence, ensure_ascii=False),
                source=f"knolo:{hit['receiptId']}:{hit['objectId']}",
            )
        )
    return fragments


def load_fragments(query: str) -> list[llm.Fragment]:
    """Retrieve local Knolo evidence and its receipt identifiers."""
    if not query.strip():
        raise ValueError("A search query is required")
    return asyncio.run(search(query))


@llm.hookimpl
def register_fragment_loaders(register):
    register("knolo", load_fragments)
