"""List Knolo tools through Semantic Kernel and run search and status.

No model call.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from pathlib import Path

from semantic_kernel import Kernel

import agent

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]

RECEIPT_PATTERN = re.compile(r"qr_[a-f0-9]{24}")


def blocked_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = config_path.parent / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = config_path.parent / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def as_text(result: object) -> str:
    value = getattr(result, "value", result)
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        parts: list[str] = []
        for item in value:
            text = getattr(item, "text", None)
            if isinstance(text, str):
                parts.append(text)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        if parts:
            return "\n".join(parts)
    if isinstance(value, dict) and isinstance(value.get("text"), str):
        return value["text"]
    raise SystemExit(f"tool returned {value!r}")


def tool_body(result: object) -> dict:
    text = as_text(result)
    if "AUDIT_UNAVAILABLE" in text or text.startswith("IMAGE_INVALID"):
        return {"error": text}
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise SystemExit(f"tool JSON was {type(parsed).__name__}")
    return parsed


async def assert_audit_unavailable(config_path: Path) -> None:
    plugin = agent.knolo_plugin(str(blocked_config(config_path)))
    async with plugin:
        kernel = Kernel()
        kernel.add_plugin(plugin)
        result = await kernel.invoke(
            function_name="knolo_search", plugin_name="knolo", query="refunds", limit=1
        )
        if "AUDIT_UNAVAILABLE" not in as_text(result):
            raise SystemExit(f"audit error {as_text(result)}")
    print("audit unavailable: ok")


async def assert_missing_config_fails_closed(tmp: Path) -> None:
    plugin = agent.knolo_plugin(str(tmp / "missing-knolo-mcp.json"))
    try:
        async with plugin:
            kernel = Kernel()
            kernel.add_plugin(plugin)
            result = await kernel.invoke(
                function_name="knolo_status", plugin_name="knolo"
            )
            raise SystemExit(f"missing config served {as_text(result)!r}")
    except SystemExit:
        raise
    except Exception as error:
        text = str(error) or type(error).__name__
        print(f"missing config fails closed: ok ({text.splitlines()[0][:80]})")
        return
    raise SystemExit("missing config did not fail closed")


async def main() -> None:
    config_path = Path(os.environ["KNOLO_MCP_CONFIG"])
    audit_dir = Path(json.loads(config_path.read_text(encoding="utf-8"))["auditDir"])

    plugin = agent.knolo_plugin(str(config_path))
    async with plugin:
        kernel = Kernel()
        added = kernel.add_plugin(plugin)
        names = sorted(added.functions)
        missing = [name for name in EXPECTED_TOOLS if name not in names]
        if missing:
            raise SystemExit(f"missing tools {missing}")
        print(f"tools: {names}")

        status = await kernel.invoke(
            function_name="knolo_status", plugin_name="knolo"
        )
        body = tool_body(status)
        if body.get("error"):
            raise SystemExit(f"knolo_status failed: {body['error']}")
        print(f"status: {json.dumps(body)[:100]}")

        search = await kernel.invoke(
            function_name="knolo_search", plugin_name="knolo", query="refunds", limit=3
        )
        hits = tool_body(search)
        if hits.get("error"):
            raise SystemExit(f"knolo_search failed: {hits['error']}")
        receipt_ids = [hit.get("receiptId") for hit in hits.get("hits", [])]
        if not receipt_ids or not RECEIPT_PATTERN.match(receipt_ids[0]):
            raise SystemExit(f"no qr_ receipt in {receipt_ids}")
        print(f"search: {len(hits.get('hits', []))} hits, receipt {receipt_ids[0]}")

    receipts = [name for name in os.listdir(audit_dir) if name.endswith(".json")]
    if not receipts:
        raise SystemExit("audit dir has no receipt file")
    print(f"receipts written: {len(receipts)}")

    await assert_audit_unavailable(config_path)
    await assert_missing_config_fails_closed(config_path.parent)
    print("smoke: ok")


if __name__ == "__main__":
    asyncio.run(main())
