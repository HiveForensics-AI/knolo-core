"""List Knolo tools through Semantic Kernel and run one search. No model call."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from semantic_kernel import Kernel
from semantic_kernel.connectors.mcp import MCPStdioPlugin
from semantic_kernel.contents import TextContent
from semantic_kernel.functions import FunctionResult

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


def blocked_config(config_path: Path, destination: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = destination / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = destination / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def plugin(
    config_path: Path,
) -> MCPStdioPlugin:
    return MCPStdioPlugin(
        name="knolo",
        description="Knolo verified knowledge image tools",
        command=server.server_command(),
        args=server.full_args(config_path),
        load_prompts=False,
        request_timeout=60,
    )


def as_text(result: FunctionResult | None) -> str:
    blocks = result.value if result is not None else None
    if isinstance(blocks, list) and len(blocks) == 1 and isinstance(blocks[0], TextContent):
        return blocks[0].text
    raise ValueError("Expected a single Semantic Kernel text block from Knolo.")


def search_body(text: str) -> dict:
    parsed = json.loads(text) if text.startswith("{") else None
    if isinstance(parsed, dict) and isinstance(parsed.get("hits"), list):
        return parsed
    raise SystemExit(f"search result has no hits: {text}")


async def assert_search(config_path: Path) -> tuple[list[str], str, str]:
    async with plugin(config_path) as knolo:
        kernel = Kernel()
        registered = kernel.add_plugin(knolo, plugin_name="knolo")
        names = sorted(registered.functions)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")
        result = await kernel.invoke(
            registered["knolo_search"],
            query="enterprise refunds",
            limit=4,
        )
        body = search_body(as_text(result))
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
        if not (
            isinstance(receipt_id, str)
            and receipt_id.startswith("qr_")
            and receipt_id[3:].isalnum()
        ):
            raise SystemExit(f"receiptId {receipt_id!r}")
        config = json.loads(config_path.read_text(encoding="utf-8"))
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        saved = json.loads(receipt_path.read_text(encoding="utf-8"))
        if saved.get("receiptId") != receipt_id or saved.get("stateRoot") != state_root:
            raise SystemExit("Stored receipt and search result disagree.")
        return names, excerpt, receipt_id


async def assert_audit_unavailable(config_path: Path) -> None:
    async with plugin(config_path) as knolo:
        kernel = Kernel()
        registered = kernel.add_plugin(knolo, plugin_name="knolo")
        result = await kernel.invoke(
            registered["knolo_search"],
            query="refunds",
            limit=1,
        )
        text = as_text(result)
        if not text.startswith("AUDIT_UNAVAILABLE: "):
            raise SystemExit(f"audit error {text}")


async def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    names, excerpt, receipt_id = await assert_search(config_path)
    with TemporaryDirectory() as temp:
        await assert_audit_unavailable(blocked_config(config_path, Path(temp)))
    json.dump(
        {
            "tools": names,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
