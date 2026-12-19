"""List Knolo tools through AutoGen's McpWorkbench and run one search.

No model call. The workbench is the part of AutoGen that speaks MCP;
this smoke uses it directly, without an agent or a model client.
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from autogen_ext.tools.mcp import McpWorkbench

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


def blocked_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = config_path.parent / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = config_path.parent / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def search_body(result: object) -> dict:
    if getattr(result, "is_error", False):
        raise SystemExit(f"search tool returned an error: {result.to_text()[:500]}")
    parsed = json.loads(result.to_text())
    if isinstance(parsed, dict) and isinstance(parsed.get("hits"), list):
        return parsed
    raise SystemExit("search result has no hits")


def assert_search_body(config_path: Path, body: dict) -> tuple[str, str]:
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
    return str(excerpt), receipt_id


async def assert_search(config_path: Path) -> tuple[list[str], str, str]:
    async with McpWorkbench(server.server_parameters(config_path)) as workbench:
        tools = await workbench.list_tools()
        names = sorted(tool["name"] for tool in tools)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")
        result = await workbench.call_tool(
            "knolo_search",
            {"query": "enterprise refunds", "limit": 4},
        )
        excerpt, receipt_id = assert_search_body(
            config_path, search_body(result)
        )
        return names, excerpt, receipt_id


async def assert_audit_unavailable(config_path: Path) -> None:
    async with McpWorkbench(
        server.server_parameters(blocked_config(config_path))
    ) as workbench:
        result = await workbench.call_tool(
            "knolo_search",
            {"query": "refunds", "limit": 1},
        )
        if "AUDIT_UNAVAILABLE" not in result.to_text():
            raise SystemExit(f"audit error {result.to_text()}")


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    names, excerpt, receipt_id = await assert_search(config_path)
    await assert_audit_unavailable(config_path)
    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
