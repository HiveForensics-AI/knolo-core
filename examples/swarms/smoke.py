"""List Knolo tools through Swarms MCPManager, search a pinned image, verify
the image pin, and confirm fail-closed audit and pin behavior. No model call.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import agent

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


def bad_pin_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    config["mounts"][0]["sha256"] = "c" * 64
    bad = config_path.parent / "knolo-mcp-bad-pin.json"
    bad.write_text(json.dumps(config), encoding="utf-8")
    return bad


def tool_body(response: object) -> dict:
    if not isinstance(response, dict):
        raise SystemExit(f"unexpected tool response type: {type(response).__name__}")
    if response.get("is_error"):
        payload = response.get("error") or response.get("result")
        raise SystemExit(f"tool error {payload!r}")
    raw = response.get("result")
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    raise SystemExit(f"tool result has no JSON object body: {response!r}")


def assert_audit_unavailable(config_path: Path) -> None:
    blocked = agent.knolo_manager(blocked_config(config_path))
    response = blocked.call_tool(
        "knolo_search", {"query": "refunds", "limit": 1}
    )
    text = str(response.get("error") or response.get("result") or "")
    if not response.get("is_error") or not text.startswith("AUDIT_UNAVAILABLE:"):
        raise SystemExit(f"expected AUDIT_UNAVAILABLE error, got {response!r}")


def assert_bad_pin_exits(config_path: Path) -> None:
    command, args = agent.server_command()
    completed = subprocess.run(
        [command, *args, "--config", str(bad_pin_config(config_path))],
        check=False,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if completed.returncode == 0:
        raise SystemExit("bad pin exited 0")
    if "IMAGE_INVALID" not in completed.stderr:
        raise SystemExit(completed.stderr or completed.stdout)
    if "serving stdio" in completed.stderr:
        raise SystemExit("server served tools after a bad pin")


def main() -> None:
    config_path = agent.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )

    manager = agent.knolo_manager(config_path)
    names = sorted(manager.list_tool_names())
    if names != EXPECTED_TOOLS:
        raise SystemExit(f"tools {names}")
    for graph_tool in GRAPH_TOOLS:
        if graph_tool in names:
            raise SystemExit(f"unexpected graph tool {graph_tool}")

    body = tool_body(
        manager.call_tool(
            "knolo_search", {"query": "enterprise refunds", "limit": 4}
        )
    )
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

    config = json.loads(config_path.read_text(encoding="utf-8"))
    receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    if receipt.get("version") != "openclaw-knolo-query-v1":
        raise SystemExit(f"receipt version {receipt.get('version')!r}")

    verified = tool_body(
        manager.call_tool("knolo_verify", {"imageId": image_id})
    )
    results = verified.get("results")
    if not isinstance(results, list) or len(results) != 1:
        raise SystemExit(f"verify results {results!r}")
    image = results[0]
    if image.get("valid") is not True or image.get("stateRoot") != state_root:
        raise SystemExit(f"verify image {image!r}")

    assert_audit_unavailable(config_path)
    assert_bad_pin_exits(config_path)

    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "objectId": object_id,
            "receiptId": receipt_id,
            "imageVerified": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
