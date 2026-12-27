"""Real Knolo MCP and AutoGen replay integration; no model API is called.

Use only the synthetic google_adk_python fixture described in the README.
All failure configs and receipts live in a temporary directory owned here.
"""

from __future__ import annotations

import asyncio
import copy
import json
import tempfile
from pathlib import Path

from agent import READER_TOOLS, build_agent, config_path, server_params
from autogen_agentchat.messages import ToolCallExecutionEvent, ToolCallRequestEvent
from autogen_core import FunctionCall
from autogen_core.models import CreateResult, RequestUsage
from autogen_ext.models.replay import ReplayChatCompletionClient
from autogen_ext.tools.mcp import McpWorkbench

QUERY = "enterprise refunds"
PASSAGE = "Annual enterprise refunds are available within 30 days."


def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def json_body(text: str) -> dict:
    result = json.loads(text)
    require(isinstance(result, dict), "Expected a tool JSON object")
    return result


def body(result) -> dict:
    require(not result.is_error, f"Tool failed: {result.to_text()}")
    return json_body(result.to_text())


def write_config(directory: Path, name: str, config: dict) -> Path:
    path = directory / f"{name}.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    return path


def check_search(result: dict, config: dict) -> dict:
    mount = config["mounts"][0]
    require(len(result["hits"]) == 1, "Expected one matching passage")
    hit = result["hits"][0]
    require(hit["excerpt"] == PASSAGE, "Unexpected search excerpt")
    require(hit["imageId"] == mount["id"], "Search image identity mismatch")
    require(hit["stateRoot"] == mount["stateRoot"], "Search state root mismatch")
    require(len(result["receipts"]) == 1, "Expected one query receipt")
    row = result["receipts"][0]
    for field in ("imageId", "stateRoot", "receiptId", "planRoot", "resultRoot"):
        require(row[field] == hit[field], f"Receipt row mismatch: {field}")
    receipt = json.loads(
        (Path(config["auditDir"]) / f"{row['receiptId']}.json").read_text(
            encoding="utf-8"
        )
    )
    require(
        receipt["version"] == "openclaw-knolo-query-v1", "Unexpected receipt format"
    )
    require(receipt["receiptId"] == row["receiptId"], "Persisted receipt ID mismatch")
    require(receipt["imageId"] == mount["id"], "Persisted receipt image mismatch")
    require(
        receipt["stateRoot"] == mount["stateRoot"], "Persisted receipt root mismatch"
    )
    require(receipt["byteSha256"] == mount["sha256"], "Persisted receipt SHA mismatch")
    require(receipt["query"] == QUERY, "Persisted receipt query mismatch")
    require(
        receipt["caller"]["agentId"] == config["agentId"], "Receipt caller mismatch"
    )
    require(
        receipt["caller"]["sessionId"] == config["sessionId"],
        "Receipt session mismatch",
    )
    query_result = receipt["queryResult"]
    for field in ("stateRoot", "planRoot", "resultRoot"):
        require(
            query_result[field] == hit[field], f"Persisted result mismatch: {field}"
        )
    require(
        receipt["returned"]
        == [{"objectId": hit["objectId"], "start": hit["start"], "end": hit["end"]}],
        "Receipt evidence range mismatch",
    )
    return hit


def check_get(result: dict, hit: dict) -> None:
    for field in ("imageId", "objectId", "stateRoot", "start", "end"):
        require(result[field] == hit[field], f"Get identity/range mismatch: {field}")
    require(result["content"] == PASSAGE, "Get content mismatch")


def check_verify(result: dict, config: dict) -> None:
    mount = config["mounts"][0]
    require(len(result["results"]) == 1, "Expected one verified image")
    verified = result["results"][0]
    require(verified["valid"] is True, "Image verification failed")
    require(verified["imageId"] == mount["id"], "Verify image mismatch")
    require(verified["stateRoot"] == mount["stateRoot"], "Verify root mismatch")
    require(verified["byteSha256"] == mount["sha256"], "Verify SHA mismatch")


async def expect_error(workbench, name: str, arguments: dict, code: str) -> None:
    result = await workbench.call_tool(name, arguments)
    require(result.is_error, f"{name} unexpectedly succeeded")
    require(
        result.to_text().startswith(f"{code}:"),
        f"Unexpected failure: {result.to_text()}",
    )
    require(PASSAGE not in result.to_text(), "Failure returned protected content")


async def check_startup_rejection(path: Path) -> None:
    params = server_params(path)
    process = await asyncio.create_subprocess_exec(
        params.command,
        *params.args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=60)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()
    require(process.returncode != 0, "Server accepted an invalid pin")
    require(b"IMAGE_INVALID:" in stderr, f"Wrong startup failure: {stderr!r}")
    require(b"serving stdio" not in stderr, "Server served tools with an invalid pin")
    require(not stdout, "Invalid-pin server emitted protocol output")


def tool_call(name: str, arguments: dict) -> CreateResult:
    return CreateResult(
        finish_reason="function_calls",
        content=[FunctionCall(id=name, name=name, arguments=json.dumps(arguments))],
        usage=RequestUsage(prompt_tokens=0, completion_tokens=0),
        cached=False,
    )


async def check_agent(workbench: McpWorkbench, config: dict, hit: dict) -> dict:
    get_args = {key: hit[key] for key in ("imageId", "objectId", "stateRoot")}
    calls = [
        ("knolo_search", {"query": QUERY, "imageIds": [hit["imageId"]], "limit": 4}),
        ("knolo_get", get_args),
        ("knolo_verify", {"imageId": hit["imageId"]}),
    ]
    replay = ReplayChatCompletionClient(
        [
            *(tool_call(name, args) for name, args in calls),
            "The requested search, read and integrity checks completed.",
        ]
    )
    try:
        agent = await build_agent(replay, workbench)
        result = await agent.run(
            task="Search the enterprise refund policy, read it and verify its image."
        )
    finally:
        await replay.close()
    requests = [
        call
        for message in result.messages
        if isinstance(message, ToolCallRequestEvent)
        for call in message.content
    ]
    require(
        [(call.name, json.loads(call.arguments)) for call in requests] == calls,
        "Agent request chain mismatch",
    )
    executed = [
        item
        for message in result.messages
        if isinstance(message, ToolCallExecutionEvent)
        for item in message.content
    ]
    require(
        [item.name for item in executed] == [name for name, _ in calls],
        "Agent execution chain mismatch",
    )
    require(all(not item.is_error for item in executed), "Agent tool execution failed")
    agent_hit = check_search(json_body(executed[0].content), config)
    for field in ("imageId", "objectId", "stateRoot"):
        require(
            agent_hit[field] == hit[field],
            f"Agent searched a different object: {field}",
        )
    check_get(json_body(executed[1].content), agent_hit)
    check_verify(json_body(executed[2].content), config)
    return agent_hit


async def run(config: dict, directory: Path) -> dict:
    mount = config["mounts"][0]
    path = write_config(directory, "reader", config)
    for field, bad_value in (("sha256", "0" * 64), ("stateRoot", "sha256-" + "0" * 64)):
        invalid = copy.deepcopy(config)
        require(
            invalid["mounts"][0][field] != bad_value,
            "Bad-pin fixture equals its real pin",
        )
        invalid["mounts"][0][field] = bad_value
        await check_startup_rejection(write_config(directory, f"bad-{field}", invalid))

    async with McpWorkbench(server_params(path)) as workbench:
        require(
            {tool["name"] for tool in await workbench.list_tools()} == READER_TOOLS,
            "Unexpected tool catalog",
        )
        status = body(await workbench.call_tool("knolo_status", {}))
        require(
            status["mounts"]
            == [
                {
                    "imageId": mount["id"],
                    "stateRoot": mount["stateRoot"],
                    "source": "local",
                    "status": "ready",
                }
            ],
            "Status identity mismatch",
        )
        hit = check_search(
            body(
                await workbench.call_tool(
                    "knolo_search",
                    {"query": QUERY, "imageIds": [mount["id"]], "limit": 4},
                )
            ),
            config,
        )
        get_args = {key: hit[key] for key in ("imageId", "objectId", "stateRoot")}
        check_get(body(await workbench.call_tool("knolo_get", get_args)), hit)
        check_verify(
            body(await workbench.call_tool("knolo_verify", {"imageId": mount["id"]})),
            config,
        )
        missing = body(
            await workbench.call_tool(
                "knolo_search", {"query": "unfindableword", "imageIds": [mount["id"]]}
            )
        )
        require(missing["hits"] == [], "Empty search returned hits")
        await expect_error(
            workbench,
            "knolo_get",
            {**get_args, "objectId": "sha256-" + "0" * 64},
            "NOT_FOUND",
        )
        await expect_error(
            workbench,
            "knolo_get",
            {**get_args, "stateRoot": "sha256-" + "0" * 64},
            "STATE_ROOT_MISMATCH",
        )
        agent_hit = await check_agent(workbench, config, hit)

    blocker = directory / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    blocked = copy.deepcopy(config)
    blocked["auditDir"] = str(blocker / "audit")
    async with McpWorkbench(
        server_params(write_config(directory, "blocked-audit", blocked))
    ) as workbench:
        await expect_error(
            workbench, "knolo_search", {"query": QUERY}, "AUDIT_UNAVAILABLE"
        )

    denied = copy.deepcopy(config)
    denied["mounts"][0]["principal"] = "mcp:denied"
    async with McpWorkbench(
        server_params(write_config(directory, "denied", denied))
    ) as workbench:
        await expect_error(workbench, "knolo_search", {"query": QUERY}, "ACCESS_DENIED")
        await expect_error(workbench, "knolo_get", get_args, "ACCESS_DENIED")

    return {
        "imageId": hit["imageId"],
        "objectId": hit["objectId"],
        "stateRoot": hit["stateRoot"],
        "receiptId": agent_hit["receiptId"],
        "agentTools": ["knolo_search", "knolo_get", "knolo_verify"],
        "failuresChecked": [
            "bad_sha256",
            "bad_state_root",
            "audit_unavailable",
            "access_denied",
            "not_found",
            "state_root_mismatch",
        ],
        "receiptPersistenceAndIdentityChecked": True,
        "liveModelCalled": False,
    }


async def main() -> None:
    config = json.loads(config_path().read_text(encoding="utf-8"))
    require(
        len(config["mounts"]) == 1, "Smoke requires the single-image synthetic fixture"
    )
    with tempfile.TemporaryDirectory(prefix="knolo-autogen-") as temporary:
        directory = Path(temporary)
        config["auditDir"] = str(directory / "audit")
        config["sessionId"] = "autogen-offline-smoke"
        print(json.dumps(await asyncio.wait_for(run(config, directory), timeout=180)))


if __name__ == "__main__":
    asyncio.run(main())
