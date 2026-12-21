"""List Knolo tools over stdio, search, verify, and read one hit.

No model call. Flowise is not started. The smoke starts the stdio
server named in mcp.json with the MCP Python SDK and checks the tools
a Flowise Custom MCP node would receive from that server. It also
checks that flow.json carries the same server value, and that a search
fails closed with AUDIT_UNAVAILABLE when the audit directory cannot be
written.
"""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

from mcp import Client, StdioServerParameters

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]

GRAPH_TOOLS = [
    "knolo_cortex_verify",
    "knolo_kar_evaluate",
    "knolo_kar_verify",
]

MCP_PATH = Path(__file__).with_name("mcp.json")
FLOW_PATH = Path(__file__).with_name("flow.json")


def _text_payload(result: object) -> dict | None:
    content = getattr(result, "content", None)
    if not isinstance(content, list) or not content:
        return None
    block = content[0]
    text = getattr(block, "text", None)
    if not isinstance(text, str):
        return None
    parsed = json.loads(text)
    return parsed if isinstance(parsed, dict) else None


def search_body(result: object) -> dict:
    is_error = bool(getattr(result, "is_error", False) or getattr(result, "isError", False))
    structured = getattr(result, "structured_content", None)
    if structured is None:
        structured = getattr(result, "structuredContent", None)
    if is_error:
        payload = _text_payload(result)
        detail = json.dumps(payload) if payload is not None else "search tool returned an error"
        raise SystemExit(detail[:500])
    if isinstance(structured, dict) and isinstance(structured.get("hits"), list):
        return structured
    parsed = _text_payload(result)
    if isinstance(parsed, dict):
        return parsed
    raise SystemExit("search result has no structured body")


def assert_search(config_path: Path, body: dict) -> tuple[str, str, dict]:
    hits = body.get("hits")
    receipts = body.get("receipts")
    if not isinstance(hits, list) or len(hits) != 1:
        raise SystemExit(f"hits {hits!r}")
    hit = hits[0]
    if not isinstance(hit, dict):
        raise SystemExit(f"hit {hit!r}")
    excerpt = hit.get("excerpt", "")
    if "Annual enterprise refunds" not in str(excerpt):
        raise SystemExit(f"excerpt {excerpt!r}")
    object_id = hit.get("objectId")
    state_root = hit.get("stateRoot")
    if not isinstance(object_id, str) or not object_id:
        raise SystemExit(f"objectId {object_id!r}")
    if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
        raise SystemExit(f"stateRoot {state_root!r}")
    if not isinstance(receipts, list) or not receipts:
        raise SystemExit("missing receipt")
    receipt_row = receipts[0]
    if not isinstance(receipt_row, dict):
        raise SystemExit(f"receipt {receipt_row!r}")
    receipt_id = receipt_row.get("receiptId")
    if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
        raise SystemExit(f"receiptId {receipt_id!r}")
    if receipt_row.get("stateRoot") != state_root:
        raise SystemExit(f"receipt stateRoot {receipt_row.get('stateRoot')!r}")
    config = json.loads(config_path.read_text(encoding="utf-8"))
    receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    if receipt.get("version") != "openclaw-knolo-query-v1":
        raise SystemExit(f"receipt version {receipt.get('version')!r}")
    return str(excerpt), receipt_id, hit


async def assert_audit_unavailable(config_path: Path) -> None:
    """A search whose receipt cannot be persisted returns no hits."""
    config = json.loads(config_path.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory() as tmp:
        blocker = Path(tmp) / "audit-is-a-file"
        blocker.write_text("not a directory\n", encoding="utf-8")
        config["auditDir"] = str(blocker)
        blocked_path = Path(tmp) / "knolo-mcp.json"
        blocked_path.write_text(json.dumps(config), encoding="utf-8")
        command, args = server.command_args(blocked_path)
        parameters = StdioServerParameters(command=command, args=args)
        async with Client(parameters) as client:
            result = await client.call_tool(
                "knolo_search",
                {"query": "enterprise refunds", "limit": 4},
            )
    is_error = bool(
        getattr(result, "is_error", False) or getattr(result, "isError", False)
    )
    text = ""
    content = getattr(result, "content", None)
    if isinstance(content, list) and content:
        text = str(getattr(content[0], "text", ""))
    detail = text
    if not is_error or "AUDIT_UNAVAILABLE" not in detail:
        raise SystemExit(f"expected AUDIT_UNAVAILABLE, got {detail[:500]!r}")


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    saved = json.loads(MCP_PATH.read_text(encoding="utf-8"))
    if saved != server.published_mcp_config():
        raise SystemExit("mcp.json does not match the published pin")
    flow = json.loads(FLOW_PATH.read_text(encoding="utf-8"))
    flow_configs = [
        node["data"]["inputs"]["mcpServerConfig"]
        for node in flow.get("nodes", [])
        if node.get("data", {}).get("name") == "customMCP"
    ]
    if flow_configs != [saved]:
        raise SystemExit("flow.json Custom MCP value does not match mcp.json")
    command, args = server.command_args(config_path)
    parameters = StdioServerParameters(command=command, args=args)
    async with Client(parameters) as client:
        listed = await client.list_tools()
        if listed.next_cursor is not None:
            raise SystemExit("tool list is paged")
        names = sorted(tool.name for tool in listed.tools)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")
        result = await client.call_tool(
            "knolo_search",
            {"query": "enterprise refunds", "limit": 4},
        )
        excerpt, receipt_id, hit = assert_search(config_path, search_body(result))
        verified = search_body(await client.call_tool("knolo_verify", {}))
        results = verified.get("results")
        if (
            not isinstance(results, list)
            or len(results) != 1
            or results[0].get("valid") is not True
            or results[0].get("stateRoot") != hit.get("stateRoot")
        ):
            raise SystemExit(f"verify {verified!r}")
        status = search_body(await client.call_tool("knolo_status", {}))
        mounts = status.get("mounts")
        if (
            not isinstance(mounts, list)
            or len(mounts) != 1
            or mounts[0].get("status") != "ready"
            or mounts[0].get("stateRoot") != hit.get("stateRoot")
        ):
            raise SystemExit(f"status {status!r}")
        fetched = search_body(
            await client.call_tool(
                "knolo_get",
                {
                    "imageId": hit.get("imageId"),
                    "objectId": hit.get("objectId"),
                    "stateRoot": hit.get("stateRoot"),
                },
            )
        )
        if "Annual enterprise refunds" not in str(fetched.get("content", "")):
            raise SystemExit(f"get {fetched!r}")

    await assert_audit_unavailable(config_path)

    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "verified": True,
            "auditUnavailable": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
