"""Run a Pydantic Evals retrieval suite against a pinned Knolo image over stdio."""

import asyncio
import json
import subprocess
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from fastmcp import Client
from fastmcp.client.transports import StdioTransport
from pydantic_evals import Case, Dataset
from pydantic_evals.evaluators import EvaluatorContext

HERE = Path(__file__).resolve().parent
SERVER = HERE.parents[1] / "packages/mcp/bin/knolo-mcp.mjs"
FIXTURE = HERE.parent / "google_adk_python/prepare-fixture.mjs"
ANNUAL = "Annual enterprise refunds are available within 30 days."
MONTHLY = "Monthly plans are available within 14 days."


@dataclass(frozen=True)
class Expected:
    match: str
    excerpts: tuple[str, ...]


def case(name: str, query: str, match: str, *excerpts: str) -> Case:
    return Case(
        name=name,
        inputs={"query": query, "imageIds": ["support-policy"], "limit": 4},
        metadata=Expected(match, excerpts),
    )


CASES = [
    case("all terms", "enterprise refunds", "all", ANNUAL),
    case("fallback", "refunds overnight", "partial", ANNUAL),
    case("both policies", "refunds OR monthly", "any", ANNUAL, MONTHLY),
    case("no evidence", "shipping", "none"),
]


async def verified(config: Path, request: dict, response: dict) -> bool:
    # Keep queries and excerpts off the command line. A broken verifier
    # raises an evaluator failure, even in a negative control.
    result = await asyncio.to_thread(
        subprocess.run,
        ["node", HERE / "verify.mjs", config],
        input=json.dumps({"request": request, "response": response}).encode(),
        stdout=subprocess.PIPE,
        check=True,
        timeout=30,
    )
    return json.loads(result.stdout) is True


def dataset(config: Path) -> Dataset:
    async def score(ctx: EvaluatorContext[dict, dict, Expected]) -> dict[str, bool]:
        if ctx.metadata is None:
            raise ValueError("Missing expected retrieval results")
        excerpts = [hit["excerpt"] for hit in ctx.output["hits"]]
        (receipt,) = ctx.output["receipts"]
        return {
            "match_mode": receipt["match"] == ctx.metadata.match,
            "excerpts": sorted(excerpts) == sorted(ctx.metadata.excerpts),
            "evidence": await verified(config, ctx.inputs, ctx.output),
        }

    return Dataset(name="Knolo retrieval", cases=CASES, evaluators=[score])


async def run(config: Path) -> None:
    transport = StdioTransport(command="node", args=[str(SERVER), "--config", str(config)])
    async with Client(transport) as client:

        async def search(request: dict) -> dict:
            result = await client.call_tool("knolo_search", request, timeout=30)
            if result.structured_content is None:
                raise ValueError("Missing structured Knolo search result")
            return result.structured_content

        report = await dataset(config).evaluate(search, progress=False, max_concurrency=2)

    report.print(include_durations=False)
    report.assert_passed()
    # "refunds" and "enterprise refunds" lead to the same excerpt. A
    # valid record for one must still fail when attached to the other.
    annual = next(row for row in report.cases if row.name == "all terms")
    other_query = {**annual.inputs, "query": "refunds"}
    if await verified(config, other_query, annual.output):
        raise AssertionError("A different query reused a valid receipt")
    changed = deepcopy(annual.output)
    changed["hits"][0]["excerpt"] = MONTHLY
    if await verified(config, annual.inputs, changed):
        raise AssertionError("A changed excerpt passed replay")
    print("Rejected a different query and a changed excerpt.")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="knolo evals ") as folder:
        subprocess.run(
            ["node", FIXTURE, folder],
            stdout=subprocess.DEVNULL,
            check=True,
            timeout=30,
        )
        asyncio.run(run(Path(folder) / "knolo-mcp.json"))
