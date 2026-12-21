"""Run from a built checkout. No model, API key or external data."""

import asyncio
from contextlib import chdir
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / "packages"
SERVER = TOOLS / "mcp/bin/knolo-mcp.mjs"
CLI = TOOLS / "cli/bin/knolo.mjs"
DATES = "export dates"
PREVIEW = "preview rows"


def node(*args):
    return subprocess.run(
        ["node", *args], check=True, stdout=subprocess.PIPE, encoding="utf8", timeout=30
    ).stdout


async def record(directory):
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    from deepeval.test_case import MCPServer, MCPToolCall

    config = directory / "knolo-mcp.json"
    pin = json.loads(config.read_text(encoding="utf8"))["mounts"][0]
    params = StdioServerParameters(
        command="node", args=[str(SERVER), "--config", str(config)]
    )
    async with (
        stdio_client(params) as (reader, writer),
        ClientSession(reader, writer) as session,
    ):
        await session.initialize()
        tools = (await session.list_tools()).tools
        server = MCPServer(
            server_name="knolo", transport="stdio", available_tools=tools
        )

        async def call(name, args):
            result = await session.call_tool(name, args)
            if result.is_error:
                raise RuntimeError("MCP failed during " + name)
            return MCPToolCall(name=name, args=args, result=result)

        traces = {}
        for query in (DATES, PREVIEW):
            search = await call(
                "knolo_search", {"query": query, "imageIds": [pin["id"]]}
            )
            [hit] = search.result.structured_content["hits"]
            read = await call(
                "knolo_get", {k: hit[k] for k in ("imageId", "objectId", "stateRoot")}
            )
            traces[query] = (search, read)

    # Replay after the server exits. A search receipt alone cannot tell us
    # which subsequent read supplied the final text.
    for search, read in traces.values():
        [hit] = search.result.structured_content["hits"]
        bundle = directory / (hit["receiptId"] + ".json")
        node(
            CLI,
            "receipt",
            "export",
            hit["receiptId"],
            "--config",
            config,
            "--redact",
            "--out",
            bundle,
        )
        replay = json.loads(
            node(CLI, "receipt", "verify", bundle, "--pack", pin["path"])
        )
        assert replay["ok"] and replay["stateRoot"] == pin["stateRoot"]
        assert replay["receiptId"] == hit["receiptId"] and replay["decision"] == "allow"
        record = json.loads(bundle.read_text(encoding="utf8"))["receipt"]
        [returned] = record["returned"]
        assert returned["objectId"] == read.args["objectId"]
        assert record["query"] == search.args["query"]
    return pin, server, traces


async def check(root):
    from deepeval import evaluate
    from deepeval.evaluate.configs import AsyncConfig, CacheConfig, DisplayConfig
    from deepeval.test_case import LLMTestCase
    from metric import PinnedReadMetric

    node(HERE / "fixtures.mjs", root)
    old, _, earlier = await record(root / "previous")
    new, server, current = await record(root / "current")
    old_search, old_read = earlier[DATES]
    search, read = current[DATES]
    quote = read.result.structured_content["content"]
    assert old_read.result.structured_content["content"] == quote
    assert old_read.args["objectId"] == read.args["objectId"]
    assert old["id"] == new["id"] and old["stateRoot"] != new["stateRoot"]
    preview_search, preview = current[PREVIEW]
    changed = preview.result.structured_content["content"]
    assert (
        "80 rows" in changed
        and "40 rows" in earlier[PREVIEW][1].result.structured_content["content"]
    )
    print(
        "Four searches replayed. The date text and object ID persist across revisions."
    )

    def case(name, calls, answer=quote, query=DATES):
        return LLMTestCase(
            name=name,
            input=query,
            actual_output=answer,
            mcp_servers=[server],
            mcp_tools_called=list(calls),
        )

    valid = [
        case("unchanged passage", [search, read]),
        case("changed passage", [preview_search, preview], changed, PREVIEW),
    ]
    metric = PinnedReadMetric(new["id"], new["stateRoot"])
    result = evaluate(
        test_cases=valid,
        metrics=[metric],
        async_config=AsyncConfig(run_async=False),
        cache_config=CacheConfig(write_cache=False, use_cache=False),
        display_config=DisplayConfig(
            show_indicator=False, print_results=False, inspect_after_run=False
        ),
    )
    for test, row in zip(valid, result.test_results, strict=True):
        [data] = row.metrics_data
        assert row.success and data.score == 1.0, (test.name, data)
        print("accepted", test.name)

    historical = case("previous release", [old_search, old_read])
    previous = PinnedReadMetric(old["id"], old["stateRoot"])
    assert await previous.a_measure(historical) == 1.0

    # Mix actual captures only in the evaluator. Both source packs and all
    # four receipts stay unchanged.
    stale_result = read.model_copy(update={"result": old_read.result})
    controls = [
        historical,
        case("stale read", [search, old_read]),
        case("stale result on a current request", [search, stale_result]),
        case("stale search", [old_search, read]),
        case("wrong passage, same revision", [search, preview], changed),
        case("search only", [search]),
        case("out of order", [read, search]),
        case("added claim", [search, read], quote + " Also accept US format."),
        case("different question", [search, read], query=PREVIEW),
    ]
    for test in controls:
        assert metric.measure(test) == 0.0 and not metric.is_successful(), test.name
        assert await metric.a_measure(test) == 0.0, test.name
        print("rejected", test.name, "—", metric.reason)
    assert metric.measure(valid[0]) == 1.0 and metric.is_successful()
    print(
        f"Passed {len(valid)} live cases, one historical control and {len(controls)} expected rejections."
    )


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit(
            "Run the smoke without Python optimization so assertions are active."
        )
    with TemporaryDirectory() as scratch:
        env = {
            k: os.environ[k]
            for k in ("PATH", "SYSTEMROOT", "WINDIR", "PATHEXT", "COMSPEC")
            if k in os.environ
        }
        env.update(
            HOME=scratch,
            USERPROFILE=scratch,
            TEMP=scratch,
            TMP=scratch,
            TMPDIR=scratch,
            DEEPEVAL_TELEMETRY_OPT_OUT="1",
            DEEPEVAL_DISABLE_DOTENV="1",
            DEEPEVAL_NO_INSPECT_PROMPT="1",
        )
        with patch.dict(os.environ, env, clear=True), chdir(scratch):
            asyncio.run(asyncio.wait_for(check(Path(scratch)), timeout=90))
