"""List Knolo tools through AgentScope and run search and verify.

No model call. The stateful client is closed before the process exits.
"""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

from agentscope.mcp import MCPClient
from agentscope.tool import Toolkit

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]
NARROW_TOOLS = [
    "knolo_get",
    "knolo_search",
]
GRAPH_TOOLS = [
    "knolo_cortex_verify",
    "knolo_kar_evaluate",
    "knolo_kar_verify",
]


def registered_name(tool: str) -> str:
    return f"mcp__knolo__{tool}"


def blocked_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = work_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = work_dir / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def as_text(value: object) -> str:
    content = getattr(value, "content", None)
    if isinstance(content, list):
        parts = []
        for block in content:
            text = getattr(block, "text", None)
            if isinstance(text, str):
                parts.append(text)
        if parts:
            return "\n".join(parts)
    if isinstance(value, str):
        return value
    return json.dumps(value, default=str)


def tool_body(result: object) -> dict:
    text = as_text(result)
    parsed = json.loads(text) if text.startswith("{") else None
    if isinstance(parsed, dict):
        return parsed
    raise SystemExit(f"tool result is not an object: {text}")


async def connected_client(
    config: Path,
    enable_tools: list[str] | None = None,
) -> MCPClient:
    client = MCPClient(
        name="knolo",
        is_stateful=True,
        mcp_config=server.stdio_config(config),
        enable_tools=enable_tools,
    )
    await client.connect()
    return client


async def toolkit_names(client: MCPClient) -> list[str]:
    toolkit = Toolkit(mcps=[client])
    schemas = await toolkit.get_tool_schemas()
    return sorted(item["function"]["name"] for item in schemas)


async def assert_search_and_verify(config_path: Path) -> tuple[str, str]:
    client = await connected_client(config_path)
    try:
        names = await toolkit_names(client)
        expected = [registered_name(tool) for tool in EXPECTED_TOOLS]
        if names != expected:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if registered_name(graph_tool) in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")
        search = await client.get_tool("knolo_search")
        body = tool_body(
            await search(query="enterprise refunds", limit=4),
        )
        hits = body.get("hits")
        receipts = body.get("receipts")
        if not isinstance(hits, list) or len(hits) != 1:
            raise SystemExit(f"hits {hits!r}")
        hit = hits[0]
        excerpt = str(hit.get("excerpt", ""))
        if "Annual enterprise refunds" not in excerpt:
            raise SystemExit(f"excerpt {excerpt!r}")
        object_id = hit.get("objectId")
        state_root = hit.get("stateRoot")
        if not isinstance(object_id, str) or not object_id:
            raise SystemExit(f"objectId {object_id!r}")
        if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
            raise SystemExit(f"stateRoot {state_root!r}")
        if not isinstance(receipts, list) or not receipts:
            raise SystemExit("missing receipt")
        receipt_id = receipts[0].get("receiptId")
        if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
            raise SystemExit(f"receiptId {receipt_id!r}")
        verify = await client.get_tool("knolo_verify")
        verified = tool_body(await verify())
        results = verified.get("results")
        if not isinstance(results, list) or not results:
            raise SystemExit(f"verify {verified!r}")
        if results[0].get("valid") is not True:
            raise SystemExit(f"verify {results[0]!r}")
        return excerpt, receipt_id
    finally:
        await client.close()


async def assert_narrow_registration(config_path: Path) -> None:
    client = await connected_client(config_path, enable_tools=list(NARROW_TOOLS))
    try:
        names = await toolkit_names(client)
        expected = [registered_name(tool) for tool in NARROW_TOOLS]
        if names != expected:
            raise SystemExit(f"narrow tools {names}")
    finally:
        await client.close()


async def assert_audit_unavailable(config_path: Path) -> None:
    client = await connected_client(config_path)
    try:
        search = await client.get_tool("knolo_search")
        text = as_text(await search(query="refunds", limit=1))
        if "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error {text}")
    finally:
        await client.close()


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    excerpt, receipt_id = await assert_search_and_verify(config_path)
    await assert_narrow_registration(config_path)
    with tempfile.TemporaryDirectory(prefix="knolo-audit-") as tmp:
        await assert_audit_unavailable(blocked_config(config_path, Path(tmp)))
    json.dump(
        {
            "tools": EXPECTED_TOOLS,
            "narrow": NARROW_TOOLS,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "verified": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
