"""Run a LangGraph search + verify over Knolo MCP tools. No model call."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import graph as graph_module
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


async def assert_audit_unavailable(config_path: Path) -> None:
    client = server.knolo_client(blocked_config(config_path))
    tools = await client.get_tools()
    search = next(tool for tool in tools if tool.name == "knolo_search")
    try:
        result = await search.ainvoke({"query": "refunds", "limit": 1})
    except Exception as error:  # noqa: BLE001 - the code is in the text
        text = str(error)
    else:
        text = json.dumps(result, default=str)
        if "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error did not fail closed: {text}")
    if "AUDIT_UNAVAILABLE" not in text:
        raise SystemExit(f"audit error {text}")
    if "Annual enterprise refunds" in text:
        raise SystemExit(f"audit error leaked chunk text: {text}")


def assert_startup_failure_clean(config_path: Path) -> None:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    args = server.server_args()
    missing = config_path.parent / "missing-knolo-mcp.json"
    invalid = config_path.parent / "knolo-mcp-invalid.json"
    invalid.write_text("{not json", encoding="utf-8")
    for target, expected_code in (
        (missing, "IMAGE_UNAVAILABLE"),
        (invalid, "IMAGE_INVALID"),
    ):
        completed = subprocess.run(
            [command, *args, "--config", str(target)],
            check=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if completed.returncode == 0:
            raise SystemExit(f"{expected_code} config exited 0")
        if completed.stdout != "":
            raise SystemExit(
                f"{expected_code} startup wrote to stdout: {completed.stdout!r}"
            )
        if expected_code not in completed.stderr:
            raise SystemExit(completed.stderr or f"missing {expected_code}")
        if "serving stdio" in completed.stderr:
            raise SystemExit(f"server served tools after {expected_code} config")


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    pins = server.pinned_mounts(config_path)
    pinned_roots = {pin["stateRoot"] for pin in pins}
    client = server.knolo_client(config_path)
    tools = await client.get_tools()
    names = sorted(tool.name for tool in tools)
    if names != EXPECTED_TOOLS:
        raise SystemExit(f"tools {names}")
    for graph_tool in GRAPH_TOOLS:
        if graph_tool in names:
            raise SystemExit(f"unexpected graph tool {graph_tool}")
    app = graph_module.build_graph(tools, pinned_roots)
    state = await app.ainvoke({"query": "enterprise refunds"})
    excerpt = state.get("excerpt", "")
    if "Annual enterprise refunds" not in excerpt:
        raise SystemExit(f"excerpt {excerpt!r}")
    if not state.get("objectId"):
        raise SystemExit(f"objectId {state.get('objectId')!r}")
    if state.get("stateRoot") not in pinned_roots:
        raise SystemExit(f"stateRoot {state.get('stateRoot')!r}")
    receipt_id = state.get("receiptId", "")
    if not receipt_id.startswith("qr_"):
        raise SystemExit(f"receiptId {receipt_id!r}")
    if state.get("verified") is not True:
        raise SystemExit("graph did not finish with knolo_verify")
    config = json.loads(config_path.read_text(encoding="utf-8"))
    receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    if receipt.get("version") != "openclaw-knolo-query-v1":
        raise SystemExit(f"receipt version {receipt.get('version')!r}")
    await assert_audit_unavailable(config_path)
    assert_startup_failure_clean(config_path)
    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "stateRoot": state["stateRoot"],
            "verified": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
