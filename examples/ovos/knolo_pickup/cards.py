"""Read short pickup cards from the local files mount."""

import asyncio
import os
import re
from dataclasses import dataclass

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


@dataclass(frozen=True)
class Choice:
    item: str
    branch: str
    object_id: str
    root: str
    receipt: str

    def reference(self):
        return {"imageId": "files", "objectId": self.object_id, "stateRoot": self.root}


async def _call(name, args):
    config = os.environ["KNOLO_MCP_CONFIG"]
    server = StdioServerParameters(command="knolo-mcp", args=["--config", config])
    async with asyncio.timeout(8):
        async with stdio_client(server) as (reader, writer):
            async with ClientSession(reader, writer) as client:
                await client.initialize()
                result = await client.call_tool(name, args)
                if result.isError or not result.structuredContent:
                    raise ValueError(name)
                return result.structuredContent


def _card(text):
    # Box prefixes a text object with the source and line locator.
    body = text.partition("\n\n")[2].strip()
    fields = re.fullmatch(
        r"Item: ([A-Za-z][A-Za-z0-9 -]{0,31})\n"
        r"Branch: ([A-Za-z][A-Za-z -]{0,23})\n"
        r"Desk: ([A-Za-z][A-Za-z0-9 -]{0,49})",
        body,
    )
    if not fields:
        raise ValueError("Expected one short pickup card")
    return tuple(s.strip() for s in fields.groups())


def search(item):
    if not re.fullmatch(r"[a-z][a-z0-9 -]{0,31}", item):
        return ()
    # A fourth hit means three choices could silently omit the right branch.
    result = asyncio.run(
        _call(
            "knolo_search",
            {
                "query": f'"{item}"',
                "imageIds": ["files"],
                "limit": 4,
            },
        )
    )
    hits = result["hits"]
    if len(hits) > 3:
        raise ValueError("Too many matches to read aloud")
    options = {}
    for hit in hits:
        name, branch, _ = _card(hit["excerpt"])
        if name.casefold() != item:
            continue
        key = branch.casefold()
        if (
            key in {"cancel", "never mind", "repeat", "say that again"}
            or re.fullmatch(r"(the )?(first|second|third)( one)?", key)
            or "  " in key
        ):
            raise ValueError("Ambiguous spoken label")
        if hit["imageId"] != "files" or key in options or not hit["receiptId"]:
            raise ValueError("No unique, receipted branch")
        options[key] = Choice(item, branch, hit["objectId"], hit["stateRoot"], hit["receiptId"])
    return tuple(options[key] for key in sorted(options))


def read(choice):
    # Resolve the original object. A new search could silently reorder the list.
    ref = choice.reference()
    row = asyncio.run(_call("knolo_get", ref))
    if any(row[key] != value for key, value in ref.items()):
        raise ValueError("The selection changed")
    name, branch, desk = _card(row["content"])
    if name.casefold() != choice.item or branch != choice.branch:
        raise ValueError("The card does not match the spoken choice")
    return desk, {**ref, "receiptId": choice.receipt}
