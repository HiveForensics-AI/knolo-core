"""Exercise a real Knolo MCP server and AutoGen agent with an offline replay client."""

from __future__ import annotations

import asyncio
import json
import subprocess
import tempfile
from pathlib import Path

from autogen_agentchat.messages import ToolCallExecutionEvent
from autogen_core import FunctionCall
from autogen_core.models import CreateResult, RequestUsage
from autogen_ext.models.replay import ReplayChatCompletionClient
from autogen_ext.tools.mcp import McpWorkbench

from agent import READER_TOOLS, build_agent, server_params


def body(result) -> dict:
    if result.is_error:
        raise AssertionError(f"Tool failed: {result.result!r}")
    text = "\n".join(item.content for item in result.result if item.type == "TextResultContent")
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise AssertionError("Expected a JSON object from Knolo")
    return parsed


def assert_bad_pin_rejected(params) -> None:
    config_path = Path(params.args[-1])
    config = json.loads(config_path.read_text(encoding="utf-8"))
    config["mounts"][0]["sha256"] = "c" * 64
    with tempfile.TemporaryDirectory(prefix="knolo-autogen-bad-pin-") as directory:
        bad = Path(directory) / "config.json"
        bad.write_text(json.dumps(config), encoding="utf-8")
        result = subprocess.run(
            [params.command, *params.args[:-1], str(bad)],
            capture_output=True, text=True, timeout=60, check=False,
        )
        assert result.returncode != 0, "Server accepted an invalid pin"
        assert "IMAGE_INVALID" in result.stderr, result.stderr
        assert "serving stdio" not in result.stderr


async def main() -> None:
    params = server_params()
    assert_bad_pin_rejected(params)
    replay = ReplayChatCompletionClient([
        CreateResult(
            finish_reason="function_calls",
            content=[FunctionCall(id="search-1", name="knolo_search",
                                  arguments=json.dumps({"query": "enterprise refunds", "limit": 4}))],
            usage=RequestUsage(prompt_tokens=0, completion_tokens=0),
            cached=False,
        ),
        "The pinned image contains the refund passage.",
    ])
    try:
        async with McpWorkbench(server_params=params) as workbench:
            names = {tool["name"] for tool in await workbench.list_tools()}
            assert names == READER_TOOLS, names
            search = body(await workbench.call_tool("knolo_search", {"query": "enterprise refunds", "limit": 4}))
            assert len(search["hits"]) == 1
            hit = search["hits"][0]
            assert "Annual enterprise refunds" in hit["excerpt"]
            assert hit["objectId"] and hit["stateRoot"].startswith("sha256-")
            assert search["receipts"][0]["receiptId"].startswith("qr_")
            fetched = body(await workbench.call_tool("knolo_get", {"imageId": hit["imageId"], "objectId": hit["objectId"], "stateRoot": hit["stateRoot"]}))
            assert "Annual enterprise refunds" in json.dumps(fetched)
            verified = body(await workbench.call_tool("knolo_verify", {}))
            assert verified["results"][0]["valid"] is True
            agent = await build_agent(replay, workbench)
            result = await agent.run(task="Find the enterprise refund passage.")
            events = [m for m in result.messages if isinstance(m, ToolCallExecutionEvent)]
            assert events, "Agent did not execute the MCP tool"
            assert any("Annual enterprise refunds" in item.content for event in events for item in event.content)
            print(json.dumps({"tools": sorted(names), "objectId": hit["objectId"],
                              "receiptId": search["receipts"][0]["receiptId"],
                              "verified": True, "badPinRejected": True, "agentToolCall": True, "liveModelCalled": False}))
    finally:
        await replay.close()


if __name__ == "__main__":
    asyncio.run(main())
