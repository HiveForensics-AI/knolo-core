"""Search the mounted pack from Python and print the best passage.

Usage: python python/search.py /absolute/knolo-mcp.json "stdout fragment"
"""

import asyncio
import json
import sys
from pathlib import Path

from mcp import Client, StdioServerParameters

SERVER = Path(__file__).resolve().parents[3] / "packages/mcp/bin/knolo-mcp.mjs"


async def call(client: Client, name: str, arguments: dict) -> dict:
    result = await client.call_tool(name, arguments)
    if result.is_error:
        # A tool failure is a normal result. It does not raise.
        sys.exit(result.content[0].text)
    return json.loads(result.content[0].text)


async def main(config: str, query: str) -> None:
    server = StdioServerParameters(
        command="node", args=[str(SERVER), "--config", config]
    )
    async with Client(server, read_timeout_seconds=30) as client:
        found = await call(client, "knolo_search", {"query": query, "limit": 1})
        if not found["hits"]:
            sys.exit("No passage matched. Try fewer or different words.")
        hit = found["hits"][0]
        passage = await call(
            client,
            "knolo_get",
            {key: hit[key] for key in ("imageId", "objectId", "stateRoot")},
        )
        print(json.dumps({"hit": hit, "passage": passage}, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    asyncio.run(main(sys.argv[1], sys.argv[2]))
