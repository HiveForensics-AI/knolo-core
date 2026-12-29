"""One Browser Use 1.x action backed by a local, read-only Knolo MCP session."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from browser_use import Tools
from mcp import ClientSession, StdioServerParameters, stdio_client

SERVER = Path(__file__).resolve().parents[2] / "packages/mcp/bin/knolo-mcp.mjs"
IMAGE = "support-policy"
QUERIES = {"annual": "enterprise refunds", "monthly": "monthly plans"}


class PolicyUnavailable(RuntimeError):
    """Do not display a policy quote for this call."""


async def _call(session: ClientSession, name: str, **args: Any) -> dict[str, Any]:
    result = await session.call_tool(name, args)
    if result.is_error or not isinstance(result.structured_content, dict):
        raise PolicyUnavailable(f"{name} did not return a usable result")
    return result.structured_content


def _only(rows: object) -> dict[str, Any]:
    if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
        raise PolicyUnavailable("Expected exactly one result")
    return rows[0]


def register_policy(tools: Tools, session: ClientSession) -> None:
    """The browser agent selects a plan. The host supplies the actual query."""

    @tools.action(
        "Quote an annual or monthly plan with its source. Do not infer eligibility."
    )
    async def quote_plan(plan: Literal["annual", "monthly"]) -> str:
        # Ask for two hits to detect an ambiguous match.
        search = await _call(
            session, "knolo_search", imageIds=[IMAGE], query=QUERIES[plan], limit=2
        )
        hit = _only(search.get("hits"))
        if hit.get("kind") != "chunk" or hit.get("match") != "all":
            raise PolicyUnavailable("Expected a full match")
        receipt = _only(search.get("receipts"))
        ref = {key: hit.get(key) for key in ("imageId", "objectId", "stateRoot")}
        if ref["imageId"] != IMAGE or not all(
            isinstance(v, str) and v.strip() for v in ref.values()
        ):
            raise PolicyUnavailable("Missing or unexpected source")
        receipt_id = hit.get("receiptId")
        if (
            not isinstance(receipt_id, str)
            or not receipt_id.startswith("qr_")
            or receipt.get("receiptId") != receipt_id
            or receipt.get("imageId") != IMAGE
            or receipt.get("stateRoot") != ref["stateRoot"]
            or receipt.get("match") != "all"
        ):
            raise PolicyUnavailable("Search receipt does not match the hit")

        verified = await _call(session, "knolo_verify", imageId=IMAGE)
        pin = _only(verified.get("results"))
        if (
            pin.get("valid") is not True
            or pin.get("imageId") != IMAGE
            or pin.get("stateRoot") != ref["stateRoot"]
        ):
            raise PolicyUnavailable("Image does not match the search snapshot")
        obj = await _call(session, "knolo_get", **ref)
        quote = obj.get("content")
        if (
            any(obj.get(k) != v for k, v in ref.items())
            or not isinstance(quote, str)
            or not quote.strip()
        ):
            raise PolicyUnavailable("No matching source text")
        source = {**ref, "receiptId": receipt_id}
        return json.dumps(
            {"plan": plan, "quote": quote, "source": source}, ensure_ascii=False
        )


@asynccontextmanager
async def policy_tools(config: Path) -> AsyncIterator[Tools]:
    """Keep both stdio and the MCP session alive for the entire host run."""
    server = StdioServerParameters(
        command="node", args=[str(SERVER), "--config", str(config.resolve(strict=True))]
    )
    async with stdio_client(server) as streams:
        async with ClientSession(*streams) as session:
            await session.initialize()
            tools = Tools()
            register_policy(tools, session)
            yield tools
