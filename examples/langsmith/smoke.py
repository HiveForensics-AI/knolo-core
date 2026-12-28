"""Run the fixture, or check two local mounts against a JSON list of cases."""

import argparse
import asyncio
import json
import sys
import tempfile
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from langsmith.schemas import Example

from trial import bridge, compare


def cases(records: list[dict]) -> list[Example]:
    if not isinstance(records, list) or not records:
        raise ValueError("Expected a nonempty list of cases")
    examples = []
    seen = set()
    for row in records:
        if not isinstance(row, dict) or set(row) != {"id", "query", "excerpt"}:
            raise ValueError("Each case needs id, query and excerpt")
        if not all(isinstance(row[k], str) and row[k].strip() for k in ("id", "query")):
            raise ValueError("Case ID and query must be nonempty strings")
        if row["id"] in seen:
            raise ValueError("Duplicate case ID")
        seen.add(row["id"])
        if row["excerpt"] is not None and not isinstance(row["excerpt"], str):
            raise ValueError("Expected text or null")
        examples.append(Example(
            id=uuid5(NAMESPACE_URL, "urn:knolo:case:" + row["id"]),
            inputs={"query": row["query"]},
            outputs={"excerpt": row["excerpt"]},
        ))
    return examples


async def fixture():
    labels = cases([
        {"id": "a", "query": "projector", "excerpt": "Return the projector to shelf 12."},
        {"id": "b", "query": "tripod", "excerpt": "Return the tripod to shelf 34."},
        {"id": "c", "query": "headphones", "excerpt": "Return the headphones to shelf 56."},
        {"id": "d", "query": "telescope", "excerpt": None},
    ])
    with tempfile.TemporaryDirectory(prefix="knolo paired ") as tmp:
        config = Path(tmp) / "knolo-mcp.json"
        await asyncio.to_thread(bridge, "prepare", config)
        changes = await compare(config, labels)
    expected = {"projector": (1, 0), "tripod": (0, 1), "headphones": (1, 1), "telescope": (1, 1)}
    actual = {row["query"]: (row["before"], row["after"]) for row in changes}
    if actual != expected:
        raise RuntimeError("Unexpected fixture scores")
    return changes


def report(changes: list[dict]) -> bool:
    losses = [row for row in changes if row["before"] > row["after"]]
    for row in changes:
        print(f"{row['before']} -> {row['after']}  {row['query']}")
    count = len(changes)
    before = sum(row["before"] for row in changes)
    after = sum(row["after"] for row in changes)
    print(f"Exact matches {before}/{count} -> {after}/{count}. Replayed {2 * count} receipts.")
    for row in losses:
        print("Lost", row["query"], *row["receipts"])
    return bool(losses)


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--gate", action="store_true", help="Exit 1 on any lost match")
    parser.add_argument("--config", type=Path, help="Local MCP config with before and after mounts")
    parser.add_argument("--cases", type=Path, help="JSON cases for the supplied mounts")
    args = parser.parse_args()
    if bool(args.config) != bool(args.cases):
        parser.error("--config and --cases must be supplied together")
    if args.config:
        labels = cases(json.loads(args.cases.read_text(encoding="utf-8")))
        changes = await compare(args.config, labels)
    else:
        changes = await fixture()
    lost = report(changes)
    return 1 if args.gate and lost else 0


if __name__ == "__main__":
    try:
        status = asyncio.run(main())
    except Exception as exc:
        print("Evaluation incomplete.", exc, file=sys.stderr)
        status = 2
    raise SystemExit(status)
