"""Exercise the real Chainlit callbacks against the Knolo fixture, without a browser."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path
from uuid import uuid4

import chainlit as cl
from chainlit.config import config
from chainlit.context import init_ws_context
from chainlit.session import WebsocketSession

import chainlit_app  # Registers the application's callbacks.
import server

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
        raise SystemExit("stored receipt does not match the search reply")
    return str(excerpt), receipt_id


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    saved = json.loads(MCP_PATH.read_text(encoding="utf-8"))
    if saved != server.published_mcp_config():
        raise SystemExit("mcp.json does not match the published pin")
    # Capture only the browser-bound messages; Chainlit runs both registered hooks.
    replies = []

    async def emit(event, data):
        if event == "new_message" and data.get("type") == "assistant_message":
            replies.append(data["output"])

    async def unexpected_call(*args):
        raise AssertionError("The fixture should not request browser input")

    session = WebsocketSession(
        id=str(uuid4()), socket_id=str(uuid4()), emit=emit, emit_call=unexpected_call,
        user_env={}, client_type="webapp",
    )
    init_ws_context(session)
    try:
        await config.code.on_chat_start()
        if replies != ["Knolo tools: " + ", ".join(EXPECTED_TOOLS)]:
            raise SystemExit(f"unexpected greeting: {replies!r}")
        await config.code.on_message(cl.Message(content="enterprise refunds", type="user_message"))
        if len(replies) != 2:
            raise SystemExit(f"expected one search reply: {replies!r}")
        excerpt, receipt_id = assert_search(config_path, json.loads(replies[1]))
    finally:
        await session.delete()

    json.dump(
        {
            "tools": EXPECTED_TOOLS,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
