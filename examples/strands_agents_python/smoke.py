"""List Knolo tools through the Strands Agents SDK, search a pinned image,
verify the image pin, and confirm audit fail-closed behavior.
No model call.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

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


def _result_field(result: object, key: str) -> object:
    if isinstance(result, dict):
        return result.get(key)
    return getattr(result, key, None)


def tool_body(result: object) -> dict:
    status = _result_field(result, "status")
    is_error = _result_field(result, "isError") or _result_field(result, "is_error")
    if status == "error" or is_error:
        raise SystemExit(f"tool error {_result_field(result, 'content')!r}")
    body = _result_field(result, "structuredContent")
    if not isinstance(body, dict):
        body = _result_field(result, "structured_content")
    if not isinstance(body, dict):
        content = _result_field(result, "content")
        if isinstance(content, list) and content:
            first = content[0]
            text = (
                first.get("text")
                if isinstance(first, dict)
                else getattr(first, "text", None)
            )
            if isinstance(text, str):
                parsed = json.loads(text)
                if isinstance(parsed, dict):
                    body = parsed
    if not isinstance(body, dict):
        raise SystemExit(f"tool result has no structured body: {result!r}")
    return body


def error_text(result: object) -> str:
    content = _result_field(result, "content")
    block = content[0] if isinstance(content, list) and content else None
    text = (
        block.get("text")
        if isinstance(block, dict)
        else getattr(block, "text", None)
    )
    if not isinstance(text, str):
        raise SystemExit(f"audit error {result!r}")
    return text


def assert_audit_unavailable(config_path: Path) -> None:
    blocked = server.knolo_client(blocked_config(config_path))
    with blocked:
        result = blocked.call_tool_sync(
            tool_use_id="knolo-audit-check",
            name="knolo_search",
            arguments={"query": "refunds", "limit": 1},
        )
        status = _result_field(result, "status")
        text = error_text(result)
        if status != "error" or not text.startswith("AUDIT_UNAVAILABLE:"):
            raise SystemExit(f"audit error {result!r}")


def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    client = server.knolo_client(config_path)
    with client:
        tools = client.list_tools_sync()
        names = sorted(tool.tool_name for tool in tools)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")

        result = client.call_tool_sync(
            tool_use_id="knolo-search-1",
            name="knolo_search",
            arguments={"query": "enterprise refunds", "limit": 4},
        )
        body = tool_body(result)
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
            raise SystemExit(
                f"receipt stateRoot {receipt_row.get('stateRoot')!r}"
            )
        config = json.loads(config_path.read_text(encoding="utf-8"))
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("version") != "openclaw-knolo-query-v1":
            raise SystemExit(f"receipt version {receipt.get('version')!r}")

        verify_result = client.call_tool_sync(
            tool_use_id="knolo-verify-1",
            name="knolo_verify",
            arguments={"imageId": image_id},
        )
        verified = tool_body(verify_result)
        results = verified.get("results")
        if not isinstance(results, list) or len(results) != 1:
            raise SystemExit(f"verify results {results!r}")
        image = results[0]
        if image.get("valid") is not True or image.get("stateRoot") != state_root:
            raise SystemExit(f"verify image {image!r}")

    assert_audit_unavailable(config_path)
    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "imageVerified": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
