"""List Knolo tools through AutoGen (autogen-ext[mcp]), search, get, and verify. No model call."""

from __future__ import annotations

import asyncio
import json
import traceback
from pathlib import Path

from autogen_core import CancellationToken
from autogen_ext.tools.mcp import mcp_server_tools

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


def parse_tool_json(result: object) -> dict:
    if isinstance(result, dict):
        return result
    if isinstance(result, list) and result:
        first = result[0]
        for attr in ("text", "content"):
            val = getattr(first, attr, None)
            if isinstance(val, str):
                return json.loads(val)
        if isinstance(first, dict):
            for key in ("text", "content"):
                if isinstance(first.get(key), str):
                    return json.loads(first[key])
    text = getattr(result, "content", None)
    if isinstance(text, str):
        return json.loads(text)
    if isinstance(result, str):
        return json.loads(result)
    raise SystemExit(f"Unexpected tool result shape: {result!r}")


def tool_named(tools: list, name: str):
    for tool in tools:
        if getattr(tool, "name", None) == name:
            return tool
    raise SystemExit(f"missing tool {name}")


async def run_smoke(config_path: Path) -> dict:
    tools = await mcp_server_tools(server.server_params(config_path))
    names = sorted(tool.name for tool in tools)
    if names != EXPECTED_TOOLS:
        raise SystemExit(f"tools {names}")
    for graph_tool in GRAPH_TOOLS:
        if graph_tool in names:
            raise SystemExit(f"unexpected graph tool {graph_tool}")

    token = CancellationToken()

    # 1. Verify pinned image
    verify_tool = tool_named(tools, "knolo_verify")
    verify_body = parse_tool_json(
        await verify_tool.run_json({"imageId": "support-policy"}, token)
    )
    results = verify_body.get("results") or []
    if not results or results[0].get("valid") is not True:
        raise SystemExit(f"verify failed: {verify_body!r}")

    # 2. Search pinned image
    search_tool = tool_named(tools, "knolo_search")
    search_body = parse_tool_json(
        await search_tool.run_json({"query": "enterprise refunds", "limit": 4}, token)
    )
    hits = search_body.get("hits")
    receipts = search_body.get("receipts")
    if not isinstance(hits, list) or len(hits) != 1:
        raise SystemExit(f"hits {hits!r}")
    hit = hits[0]
    excerpt = str(hit.get("excerpt", ""))
    if "Annual enterprise refunds" not in excerpt:
        raise SystemExit(f"excerpt {excerpt!r}")
    object_id = str(hit.get("objectId", ""))
    state_root = str(hit.get("stateRoot", ""))
    if not object_id or not state_root.startswith("sha256-"):
        raise SystemExit(f"missing objectId/stateRoot: {hit!r}")
    if not isinstance(receipts, list) or not receipts:
        raise SystemExit("missing receipt")
    receipt_id = str(receipts[0].get("receiptId", ""))
    if not receipt_id.startswith("qr_"):
        raise SystemExit(f"receiptId {receipt_id!r}")

    # 3. Read cited object with knolo_get
    get_tool = tool_named(tools, "knolo_get")
    get_body = parse_tool_json(
        await get_tool.run_json(
            {"imageId": "support-policy", "objectId": object_id, "stateRoot": state_root},
            token,
        )
    )
    if "Annual enterprise refunds" not in str(get_body.get("content", "")):
        raise SystemExit(f"get content mismatch: {get_body!r}")

    # 4. Fail-closed check when auditDir is unwritable
    blocked_tools = await mcp_server_tools(server.server_params(blocked_config(config_path)))
    blocked_search = tool_named(blocked_tools, "knolo_search")
    try:
        blocked_res = await blocked_search.run_json({"query": "refunds", "limit": 1}, token)
        blocked_text = json.dumps(blocked_res, default=str)
    except Exception as err:
        blocked_text = "".join(traceback.format_exception(err))
    if "AUDIT_UNAVAILABLE" not in blocked_text:
        raise SystemExit(f"expected AUDIT_UNAVAILABLE, got: {blocked_text}")

    return {
        "modelCalled": False,
        "tools": names,
        "verified": True,
        "objectId": object_id,
        "stateRoot": state_root,
        "receiptId": receipt_id,
    }


def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    summary = asyncio.run(run_smoke(config_path))
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
