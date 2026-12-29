"""Validate Knolo MCP tools through Anthropic's official async_mcp_tool helper.

Offline by default: no API key and no Claude model call.
Pass --live with ANTHROPIC_API_KEY set to invoke Claude via
AsyncAnthropic().beta.messages.tool_runner(...).
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

from anthropic import AsyncAnthropic
from anthropic.lib.tools import BetaAsyncFunctionTool
from mcp import ClientSession
from mcp.client.stdio import stdio_client

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]


def write_blocked_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = work_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = work_dir / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def parse_tool_output(raw: Any, label: str) -> dict[str, Any]:
    if isinstance(raw, str):
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    if isinstance(raw, list):
        for block in raw:
            if isinstance(block, dict) and isinstance(block.get("text"), str):
                parsed = json.loads(block["text"])
                if isinstance(parsed, dict):
                    return parsed
    raise SystemExit(f"{label} returned unexpected output: {raw!r}")


async def assert_audit_unavailable(config_path: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="knolo-anthropic-audit-") as tmp:
        params = server.server_params(write_blocked_config(config_path, Path(tmp)))
        async with stdio_client(params) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                listed = await session.list_tools()
                by_name = {
                    tool.name: tool
                    for tool in server.build_anthropic_tools(listed.tools, session)
                }
                try:
                    out = await by_name["knolo_search"].call(
                        {"query": "refunds", "limit": 1}
                    )
                except Exception as error:
                    combined = str(error)
                else:
                    combined = json.dumps(out, default=str)
                if "AUDIT_UNAVAILABLE" not in combined:
                    raise SystemExit(
                        f"expected AUDIT_UNAVAILABLE, got: {combined!r}"
                    )


async def run_live(
    tools: list[BetaAsyncFunctionTool[Any]],
) -> str:
    api_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("Set ANTHROPIC_API_KEY when passing --live.")
    model = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5")
    client = AsyncAnthropic(api_key=api_key)
    runner = client.beta.messages.tool_runner(
        model=model,
        max_tokens=1024,
        system=server.SYSTEM_PROMPT,
        tools=tools,
        messages=[
            {
                "role": "user",
                "content": (
                    "Use knolo_search to find the enterprise refund policy "
                    "and report the receipt id."
                ),
            }
        ],
    )
    final_message = await runner.until_done()
    parts = [
        getattr(block, "text", "")
        for block in final_message.content
        if getattr(block, "type", None) == "text"
    ]
    return "\n".join(part for part in parts if part)


async def main() -> None:
    live_mode = "--live" in sys.argv[1:]
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    params = server.server_params(config_path)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            anthropic_tools = server.build_anthropic_tools(listed.tools, session)
            names = sorted(tool.name for tool in anthropic_tools)
            if names != EXPECTED_TOOLS:
                raise SystemExit(f"unexpected tools: {names!r}")

            # Verify Anthropic ToolParam serialization offline.
            serialized_names = sorted(
                str(tool.to_dict().get("name", "")) for tool in anthropic_tools
            )
            if serialized_names != EXPECTED_TOOLS:
                raise SystemExit(
                    f"unexpected serialized Anthropic tools: {serialized_names!r}"
                )
            by_name = {tool.name: tool for tool in anthropic_tools}

            # Invoke knolo_search, knolo_get, and knolo_verify through
            # Anthropic's official async_mcp_tool wrappers.
            search_raw = await by_name["knolo_search"].call(
                {"query": "enterprise refunds", "limit": 4}
            )
            search_data = parse_tool_output(search_raw, "knolo_search")
            hits = search_data.get("hits")
            receipts = search_data.get("receipts")
            if not isinstance(hits, list) or len(hits) != 1:
                raise SystemExit(f"unexpected hits: {hits!r}")
            excerpt = str(hits[0].get("excerpt", ""))
            if "Annual enterprise refunds" not in excerpt:
                raise SystemExit(f"unexpected excerpt: {excerpt!r}")
            image_id = hits[0].get("imageId")
            state_root = hits[0].get("stateRoot")
            object_id = hits[0].get("objectId")
            if not all(
                isinstance(val, str) and val
                for val in (image_id, state_root, object_id)
            ):
                raise SystemExit(f"missing hit identity fields: {hits[0]!r}")
            if not isinstance(receipts, list) or not receipts:
                raise SystemExit("missing receipt in search result")
            receipt_id = receipts[0].get("receiptId")
            if not isinstance(receipt_id, str) or not receipt_id:
                raise SystemExit("missing receiptId")

            config = json.loads(config_path.read_text(encoding="utf-8"))
            receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
            receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
            if receipt.get("version") != "openclaw-knolo-query-v1":
                raise SystemExit(
                    f"unexpected receipt version: {receipt.get('version')!r}"
                )

            get_raw = await by_name["knolo_get"].call(
                {
                    "imageId": image_id,
                    "stateRoot": state_root,
                    "objectId": object_id,
                }
            )
            get_data = parse_tool_output(get_raw, "knolo_get")
            if "Annual enterprise refunds" not in str(
                get_data.get("content", "")
            ):
                raise SystemExit(f"unexpected knolo_get payload: {get_data!r}")

            verify_raw = await by_name["knolo_verify"].call(
                {"imageId": image_id}
            )
            verify_data = parse_tool_output(verify_raw, "knolo_verify")
            verify_results = verify_data.get("results")
            if (
                not isinstance(verify_results, list)
                or len(verify_results) != 1
                or verify_results[0].get("imageId") != image_id
                or verify_results[0].get("stateRoot") != state_root
                or verify_results[0].get("valid") is not True
            ):
                raise SystemExit(f"knolo_verify failed: {verify_data!r}")

            live_text = await run_live(anthropic_tools) if live_mode else None

    await assert_audit_unavailable(config_path)

    summary: dict[str, object] = {
        "tools": names,
        "anthropicTools": serialized_names,
        "objectId": object_id,
        "excerpt": excerpt,
        "receiptId": receipt_id,
        "verified": True,
        "auditFailureChecked": True,
        "modelCalled": live_mode,
    }
    if live_text is not None:
        summary["reply"] = live_text
    json.dump(summary, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
