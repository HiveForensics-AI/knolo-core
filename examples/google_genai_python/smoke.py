"""Validate Knolo MCP tools with the Google GenAI Python SDK.

By default this script runs completely offline with no API key and no model
call. Pass --live with GEMINI_API_KEY set to invoke Gemini with the live MCP
ClientSession passed directly in GenerateContentConfig(tools=[session]).
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

from google import genai
from mcp import ClientSession
from mcp.client.stdio import stdio_client

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]


def blocked_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = work_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = work_dir / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def tool_body(result: object, label: str) -> dict:
    is_error = getattr(result, "is_error", getattr(result, "isError", False))
    if is_error:
        raise SystemExit(f"{label} returned error: {result!r}")
    structured = getattr(
        result, "structured_content", getattr(result, "structuredContent", None)
    )
    if isinstance(structured, dict):
        return structured
    content = getattr(result, "content", None)
    if isinstance(content, list) and content:
        text = getattr(content[0], "text", None)
        if isinstance(text, str):
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    raise SystemExit(f"{label} returned no structured JSON body")


async def assert_audit_unavailable(config_path: Path) -> None:
    params = server.server_params(config_path)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await session.call_tool(
                "knolo_search", {"query": "refunds", "limit": 1}
            )
            parts: list[str] = []
            structured = getattr(
                result,
                "structured_content",
                getattr(result, "structuredContent", None),
            )
            if structured is not None:
                parts.append(json.dumps(structured, default=str))
            for item in getattr(result, "content", None) or []:
                text = getattr(item, "text", None)
                if isinstance(text, str):
                    parts.append(text)
            combined = "\n".join(parts)
            if "AUDIT_UNAVAILABLE" not in combined:
                raise SystemExit(f"expected AUDIT_UNAVAILABLE, got: {combined!r}")


async def run_live(session: ClientSession) -> str:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("Set GEMINI_API_KEY when passing --live.")
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    client = genai.Client(api_key=api_key)
    config = server.build_generate_config(session)
    response = await client.aio.models.generate_content(
        model=model,
        contents=(
            "Use knolo_search to find the enterprise refund policy and "
            "report the receipt id."
        ),
        config=config,
    )
    return response.text or ""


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
            names = sorted(tool.name for tool in listed.tools)
            if names != EXPECTED_TOOLS:
                raise SystemExit(f"unexpected tools: {names!r}")

            # Verify public google-genai SDK MCP tool wiring offline.
            gen_config = server.build_generate_config(session)
            if not gen_config.tools or gen_config.tools[0] is not session:
                raise SystemExit("GenerateContentConfig did not retain MCP session")
            gemini_tool = server.mcp_tools_to_gemini_tool(listed.tools)
            decl_names = sorted(
                decl.name
                for decl in (gemini_tool.function_declarations or [])
                if decl.name
            )
            if decl_names != EXPECTED_TOOLS:
                raise SystemExit(
                    f"unexpected Gemini FunctionDeclarations: {decl_names!r}"
                )

            # Run read-only search, get, and verify calls over stdio.
            search_res = await session.call_tool(
                "knolo_search", {"query": "enterprise refunds", "limit": 4}
            )
            search_data = tool_body(search_res, "knolo_search")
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

            get_res = await session.call_tool(
                "knolo_get",
                {
                    "imageId": image_id,
                    "stateRoot": state_root,
                    "objectId": object_id,
                },
            )
            get_data = tool_body(get_res, "knolo_get")
            if "Annual enterprise refunds" not in str(
                get_data.get("content", "")
            ):
                raise SystemExit(f"unexpected knolo_get payload: {get_data!r}")

            verify_res = await session.call_tool(
                "knolo_verify", {"imageId": image_id}
            )
            verify_data = tool_body(verify_res, "knolo_verify")
            verify_results = verify_data.get("results")
            if (
                not isinstance(verify_results, list)
                or len(verify_results) != 1
                or verify_results[0].get("imageId") != image_id
                or verify_results[0].get("stateRoot") != state_root
                or verify_results[0].get("valid") is not True
            ):
                raise SystemExit(f"knolo_verify failed: {verify_data!r}")

            live_text = await run_live(session) if live_mode else None

    with tempfile.TemporaryDirectory(prefix="knolo-audit-") as tmp:
        await assert_audit_unavailable(blocked_config(config_path, Path(tmp)))

    summary: dict[str, object] = {
        "tools": names,
        "geminiDeclarations": decl_names,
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
