"""List Knolo tools through LiveKit Agents and run offline checks. No model call."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

from livekit.agents.llm import ToolError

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


def parse_tool_body(result: object) -> dict:
    parsed: object = json.loads(result) if isinstance(result, str) else result
    if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        parsed = parsed[0]
    if isinstance(parsed, dict):
        if parsed.get("isError") or parsed.get("is_error"):
            raise SystemExit(json.dumps(parsed))
        if parsed.get("type") == "text" and isinstance(parsed.get("text"), str):
            inner = json.loads(parsed["text"])
            if isinstance(inner, dict):
                return inner
        if isinstance(parsed.get("structuredContent"), dict):
            return parsed["structuredContent"]
        return parsed
    raise SystemExit(f"tool returned unexpected payload: {result!r}")


def tool_name(tool: object) -> str:
    info = getattr(tool, "info", None)
    name = getattr(info, "name", None)
    if isinstance(name, str) and name:
        return name
    raise SystemExit(f"unable to read tool name from {tool!r}")


def assert_config_validation() -> None:
    prev_cfg = os.environ.get("KNOLO_MCP_CONFIG")
    prev_args = os.environ.get("KNOLO_MCP_ARGS")
    try:
        os.environ["KNOLO_MCP_CONFIG"] = "relative/knolo-mcp.json"
        try:
            server.mcp_config_path()
        except ValueError:
            pass
        else:
            raise SystemExit("relative KNOLO_MCP_CONFIG should raise ValueError")

        os.environ["KNOLO_MCP_ARGS"] = '{"not": "a list"}'
        try:
            server.server_args()
        except ValueError:
            pass
        else:
            raise SystemExit("non-list KNOLO_MCP_ARGS should raise ValueError")
    finally:
        if prev_cfg is None:
            os.environ.pop("KNOLO_MCP_CONFIG", None)
        else:
            os.environ["KNOLO_MCP_CONFIG"] = prev_cfg
        if prev_args is None:
            os.environ.pop("KNOLO_MCP_ARGS", None)
        else:
            os.environ["KNOLO_MCP_ARGS"] = prev_args


async def assert_audit_unavailable(config_path: Path) -> None:
    mcp_server = server.knolo_mcp_server(blocked_config(config_path))
    await mcp_server.initialize()
    try:
        tools = {tool_name(t): t for t in await mcp_server.list_tools()}
        try:
            result = await tools["knolo_search"](
                {"query": "refunds", "limit": 1}
            )
        except ToolError as error:
            text = str(error)
        except Exception as error:
            text = str(error)
        else:
            text = json.dumps(result, default=str)
        if "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error {text}")
    finally:
        await mcp_server.aclose()


async def main() -> None:
    assert_config_validation()
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    mcp_server = server.knolo_mcp_server(config_path)
    await mcp_server.initialize()
    try:
        tools_list = await mcp_server.list_tools()
        tools = {tool_name(t): t for t in tools_list}
        names = sorted(tools.keys())
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")

        verify_body = parse_tool_body(await tools["knolo_verify"]({}))
        if verify_body.get("ok") is False:
            raise SystemExit(f"verify failed {verify_body!r}")

        search_raw = await tools["knolo_search"](
            {"query": "enterprise refunds", "limit": 4}
        )
        body = parse_tool_body(search_raw)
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
        image_id = hit.get("imageId")
        object_id = hit.get("objectId")
        state_root = hit.get("stateRoot")
        if not isinstance(image_id, str) or not image_id:
            raise SystemExit(f"imageId {image_id!r}")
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

        get_raw = await tools["knolo_get"](
            {
                "imageId": image_id,
                "objectId": object_id,
                "stateRoot": state_root,
            }
        )
        get_body = parse_tool_body(get_raw)
        if "Annual enterprise refunds" not in json.dumps(get_body):
            raise SystemExit(f"knolo_get missing content {get_body!r}")

        config = json.loads(config_path.read_text(encoding="utf-8"))
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("version") != "openclaw-knolo-query-v1":
            raise SystemExit(f"receipt version {receipt.get('version')!r}")
    finally:
        await mcp_server.aclose()

    await assert_audit_unavailable(config_path)
    json.dump(
        {
            "tools": names,
            "objectId": object_id,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
