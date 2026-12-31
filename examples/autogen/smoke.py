"""List Knolo tools through AutoGen MCP adapters, search, verify, and check fail-closed guards. No model call."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

from autogen_core import CancellationToken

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


def parse_tool_body(raw_result: object) -> dict:
    if isinstance(raw_result, dict):
        return raw_result
    if isinstance(raw_result, list) and raw_result:
        first = raw_result[0]
        text = getattr(first, "text", None) or getattr(first, "content", None)
        if text is None and isinstance(first, dict):
            text = first.get("text")
        if isinstance(text, str):
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    if isinstance(raw_result, str):
        parsed = json.loads(raw_result)
        if isinstance(parsed, dict):
            return parsed
    raise SystemExit(f"unexpected tool result shape: {raw_result!r}")


def blocked_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = config_path.parent / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = config_path.parent / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def tampered_pin_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    mount = config["mounts"][0]
    first_char = mount["sha256"][0]
    flipped = "1" if first_char != "1" else "0"
    mount["sha256"] = flipped + mount["sha256"][1:]
    tampered = config_path.parent / "knolo-mcp-tampered.json"
    tampered.write_text(json.dumps(config), encoding="utf-8")
    return tampered


async def assert_audit_unavailable(config_path: Path) -> None:
    tools = await server.knolo_tools(blocked_config(config_path))
    by_name = {tool.name: tool for tool in tools}
    search_tool = by_name["knolo_search"]
    try:
        result = await search_tool.run_json(
            {"query": "refunds", "limit": 1},
            CancellationToken(),
        )
    except Exception as error:
        import traceback

        text = "".join(traceback.format_exception(error))
    else:
        text = json.dumps(result, default=str)
        if "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error did not fail closed: {text}")
    if "AUDIT_UNAVAILABLE" not in text:
        raise SystemExit(f"audit error missing AUDIT_UNAVAILABLE: {text}")
    if "Annual enterprise refunds" in text:
        raise SystemExit(f"audit error leaked chunk text: {text}")


def assert_startup_failures_clean(config_path: Path) -> None:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    args = server.server_args()
    missing = config_path.parent / "missing-knolo-mcp.json"
    invalid = config_path.parent / "knolo-mcp-invalid.json"
    invalid.write_text("{not json", encoding="utf-8")
    tampered = tampered_pin_config(config_path)

    for target, expected_tokens in (
        (missing, ("IMAGE_UNAVAILABLE",)),
        (invalid, ("IMAGE_INVALID",)),
        (tampered, ("IMAGE_PIN_MISMATCH", "PIN_MISMATCH", "sha256", "pin")),
    ):
        completed = subprocess.run(
            [command, *args, "--config", str(target)],
            check=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if completed.returncode == 0:
            raise SystemExit(f"{target.name} exited 0 unexpectedly")
        if completed.stdout != "":
            raise SystemExit(
                f"{target.name} startup wrote to stdout: {completed.stdout!r}"
            )
        if not any(tok in completed.stderr for tok in expected_tokens):
            raise SystemExit(
                f"{target.name} missing expected error ({expected_tokens}) in stderr: {completed.stderr!r}"
            )
        if "serving stdio" in completed.stderr:
            raise SystemExit(f"server served tools after {target.name} failure")


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )

    tools = await server.knolo_tools(config_path)
    names = sorted(tool.name for tool in tools)
    if names != EXPECTED_TOOLS:
        raise SystemExit(f"tools {names}")
    for graph_tool in GRAPH_TOOLS:
        if graph_tool in names:
            raise SystemExit(f"unexpected graph tool {graph_tool}")

    by_name = {tool.name: tool for tool in tools}
    token = CancellationToken()

    search_raw = await by_name["knolo_search"].run_json(
        {"query": "enterprise refunds", "limit": 4},
        token,
    )
    body = parse_tool_body(search_raw)
    hits = body.get("hits")
    receipts = body.get("receipts")
    if not isinstance(hits, list) or len(hits) != 1:
        raise SystemExit(f"hits {hits!r}")
    hit = hits[0]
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

    get_raw = await by_name["knolo_get"].run_json(
        {
            "imageId": hit["imageId"],
            "objectId": object_id,
            "stateRoot": state_root,
        },
        token,
    )
    get_body = parse_tool_body(get_raw)
    if get_body.get("objectId") != object_id:
        raise SystemExit(f"knolo_get mismatch {get_body!r}")

    verify_raw = await by_name["knolo_verify"].run_json(
        {"imageId": hit["imageId"]},
        token,
    )
    verify_body = parse_tool_body(verify_raw)
    verify_results = verify_body.get("results")
    if (
        not isinstance(verify_results, list)
        or not verify_results
        or verify_results[0].get("stateRoot") != state_root
        or verify_results[0].get("valid") is not True
    ):
        raise SystemExit(f"knolo_verify mismatch {verify_body!r}")

    await assert_audit_unavailable(config_path)
    assert_startup_failures_clean(config_path)

    json.dump(
        {
            "tools": names,
            "objectId": object_id,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "tamperedPinRejected": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
