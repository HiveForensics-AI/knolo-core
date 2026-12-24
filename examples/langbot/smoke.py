"""Start Knolo stdio MCP and verify search. Does not start LangBot Box or a model.

Validates the LangBot server.json payload and the Box process command/args
resolution first, then starts the stdio server with the MCP Python SDK the same
way a Box container runs `command` + `args`, lists tools, and runs one search.
"""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
import sys

from mcp import Client, StdioServerParameters

import server

EXPECTED_TOOLS = ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]
GRAPH_TOOLS = ["knolo_cortex_verify", "knolo_kar_evaluate", "knolo_kar_verify"]
MCP_PATH = Path(__file__).with_name("server.json")


def _text_payload(result: object) -> dict | None:
    content = getattr(result, "content", None)
    if not isinstance(content, list) or not content:
        return None
    text = getattr(content[0], "text", None)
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


async def main() -> None:
    raw_config = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw_config:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    config_path = Path(raw_config)
    if not config_path.is_absolute():
        raise SystemExit("KNOLO_MCP_CONFIG must be an absolute path.")

    saved = json.loads(MCP_PATH.read_text(encoding="utf-8"))
    if saved != server.published_server_config():
        raise SystemExit("server.json does not match the published pin")

    command = os.environ.get("KNOLO_MCP_COMMAND", server.PUBLISHED_COMMAND)
    raw_args = os.environ.get("KNOLO_MCP_ARGS")
    args = json.loads(raw_args) if raw_args is not None else list(server.PUBLISHED_ARGS)
    if not isinstance(args, list) or not all(isinstance(a, str) for a in args):
        raise SystemExit("KNOLO_MCP_ARGS must be a JSON array of strings")
    args = list(args)
    if "--config" in args:
        i = args.index("--config")
        if i + 1 >= len(args):
            raise SystemExit("KNOLO_MCP_ARGS --config is missing a path")
        args[i + 1] = str(config_path)
    else:
        args = [*args, "--config", str(config_path)]

    parameters = StdioServerParameters(command=command, args=args)
    async with Client(parameters) as client:
        listed = await client.list_tools()
        if listed.next_cursor is not None:
            raise SystemExit("tool list is paged")
        names = sorted(tool.name for tool in listed.tools)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for gt in GRAPH_TOOLS:
            if gt in names:
                raise SystemExit(f"unexpected graph tool {gt}")
        result = await client.call_tool("knolo_search", {"query": "enterprise refunds", "limit": 4})
        body = search_body(result)

    hits = body.get("hits")
    receipts = body.get("receipts")
    if not isinstance(hits, list) or len(hits) != 1:
        raise SystemExit(f"hits {hits!r}")
    excerpt = str(hits[0].get("excerpt", ""))
    if "Annual enterprise refunds" not in excerpt:
        raise SystemExit(f"excerpt {excerpt!r}")
    state_root = hits[0].get("stateRoot")
    if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
        raise SystemExit(f"stateRoot {state_root!r}")
    if not isinstance(receipts, list) or not receipts:
        raise SystemExit("missing receipt")
    receipt_id = receipts[0].get("receiptId")
    if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
        raise SystemExit(f"receiptId {receipt_id!r}")
    cfg = json.loads(config_path.read_text(encoding="utf-8"))
    receipt_file = Path(cfg["auditDir"]) / f"{receipt_id}.json"
    rec = json.loads(receipt_file.read_text(encoding="utf-8"))
    if rec.get("version") != "openclaw-knolo-query-v1":
        raise SystemExit(f"receipt version {rec.get('version')!r}")

    json.dump(
        {"host": "langbot", "tools": names, "excerpt": excerpt, "receiptId": receipt_id, "modelCalled": False, "boxStarted": False},
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
