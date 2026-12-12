"""Discover Knolo tools with Langroid and invoke its generated search handler."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import server
from langroid_agent import load_tools

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]

MCP_PATH = Path(__file__).with_name("mcp.json")


def assert_search(config_path: Path, body: dict) -> tuple[str, str]:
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
    if receipt.get("receiptId") != receipt_id or receipt.get("stateRoot") != state_root:
        raise SystemExit("persisted receipt differs from the search response")
    return str(excerpt), receipt_id


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    saved = json.loads(MCP_PATH.read_text(encoding="utf-8"))
    if saved != server.published_mcp_config():
        raise SystemExit("mcp.json does not match the published pin")
    models = await load_tools(config_path)
    names = sorted(model.name() for model in models)
    if names != EXPECTED_TOOLS:
        raise SystemExit(f"unexpected Langroid tools: {names}")
    search = next(model for model in models if model.name() == "knolo_search")
    result = await search(query="enterprise refunds", limit=4).handle_async()
    if not isinstance(result, str):
        raise SystemExit("expected a text response from the search handler")
    body = json.loads(result)
    if not isinstance(body, dict):
        raise SystemExit("expected a JSON object from the search handler")
    excerpt, receipt_id = assert_search(config_path, body)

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

