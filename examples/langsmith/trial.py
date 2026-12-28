"""Compare top-one retrieval on two pinned images with LangSmith local evaluation."""

from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
from contextlib import closing
from pathlib import Path
from typing import Any

from langsmith import Client, aevaluate, schemas
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

HERE = Path(__file__).resolve().parent
SERVER = HERE.parents[1] / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"


def bridge(action: str, config: Path, rows=None) -> None:
    subprocess.run(
        ["node", str(HERE / "bridge.mjs"), action, str(config)],
        input=json.dumps(rows) if rows is not None else None,
        text=True, encoding="utf-8", check=True, timeout=30,
    )


def exact_excerpt(outputs: dict, reference_outputs: dict) -> dict:
    """An expected absence requires a successful, receipted search with no hit."""
    score = int(outputs["excerpt"] == reference_outputs["excerpt"])
    return {"key": "exact_excerpt", "score": score}


async def search(session: ClientSession, mount: str, query: str) -> dict:
    result = await session.call_tool(
        "knolo_search", {"query": query, "imageIds": [mount], "limit": 1}
    )
    if result.isError:
        raise RuntimeError("Knolo search failed on " + mount)
    payload = result.structuredContent or json.loads(result.content[0].text)
    (receipt,) = payload["receipts"]
    hits = payload["hits"]
    if receipt["imageId"] != mount or len(hits) > 1:
        raise ValueError("Expected one mount and at most one hit")
    if hits and (hits[0]["receiptId"] != receipt["receiptId"] or hits[0]["imageId"] != mount):
        raise ValueError("Hit and receipt disagree")
    return {
        "receiptId": receipt["receiptId"],
        "excerpt": hits[0]["excerpt"] if hits else None,
    }


async def evaluate(session, client, mount, cases):
    async def target(inputs):
        return await search(session, mount, inputs["query"])

    results = await aevaluate(
        target,
        data=cases,
        evaluators=[exact_excerpt],
        experiment_prefix="knolo-" + mount,
        upload_runs=False,
        disable_evaluator_tracing=True,
        max_concurrency=0,
        client=client,
    )
    rows = {}
    async for item in results:
        example = item["example"]
        run = item["run"]
        if run.error or run.outputs is None:
            raise RuntimeError("Evaluation target failed for " + str(example.id))
        if example.id in rows:
            raise ValueError("Duplicate evaluation row")
        (metric,) = item["evaluation_results"]["results"]
        if metric.key != "exact_excerpt" or metric.score not in (0, 1):
            raise ValueError("Missing or invalid evaluation score")
        rows[example.id] = {
            "mount": mount,
            "query": example.inputs["query"],
            "receiptId": run.outputs["receiptId"],
            "excerpt": run.outputs["excerpt"],
            "score": int(metric.score),
        }
    return rows


def paired(cases: list[schemas.Example], before: dict, after: dict) -> list[dict[str, Any]]:
    ids = {case.id for case in cases}
    if not ids or len(ids) != len(cases) or ids != before.keys() or ids != after.keys():
        raise ValueError("Expected one result per example per image")
    changes = []
    for case in cases:
        old, new = before[case.id], after[case.id]
        if old["query"] != case.inputs["query"] or new["query"] != case.inputs["query"]:
            raise ValueError("Changed question in paired evaluation")
        changes.append({
            "id": str(case.id), "query": case.inputs["query"],
            "before": old["score"], "after": new["score"],
            "receipts": [old["receiptId"], new["receiptId"]],
        })
    return changes


async def compare(config: Path, cases: list[schemas.Example]) -> list[dict]:
    """Evaluate both mounts in one real stdio session and replay after disconnect."""
    config = config.resolve()
    if not cases or len({item.id for item in cases}) != len(cases):
        raise ValueError("Provide distinct cases")
    command = shutil.which("node")
    if not command:
        raise RuntimeError("Node.js is required")
    server = StdioServerParameters(command=command, args=[str(SERVER), "--config", str(config)])
    # No hosted experiment or model. Use an explicit local endpoint for the SDK client.
    with closing(Client(api_url="http://localhost:1984", auto_batch_tracing=False)) as client:
        async with stdio_client(server) as streams:
            async with ClientSession(*streams) as session:
                await session.initialize()
                before = await evaluate(session, client, "before", cases)
                # A different iteration order makes accidental positional joins visible.
                after = await evaluate(session, client, "after", cases[::-1])
    changes = paired(cases, before, after)
    await asyncio.to_thread(bridge, "check", config, [*before.values(), *after.values()])
    return changes
