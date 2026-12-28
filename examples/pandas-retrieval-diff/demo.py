"""Retrieve the data behind an agent's review queue as pandas frames."""

import json
from pathlib import Path

from retrieval_diff import affected, compare
from review import load_plan, snapshot

EXAMPLE = Path(__file__).resolve().parent
FIXTURES = EXAMPLE.parents[1] / "conformance" / "v5"
OLD = FIXTURES / "migrated-legacy-v3.fixture.base64"
NEW = FIXTURES / "migrated-v4-claims-agents.fixture.base64"
PLAN = json.loads((EXAMPLE / "plan.json").read_text(encoding="utf-8"))
BASE = snapshot(OLD, PLAN["before"])
CANDIDATE = snapshot(NEW, PLAN["after"])
QUERIES, EDGES = load_plan(PLAN)


if __name__ == "__main__":
    report = compare(QUERIES, BASE, CANDIDATE)
    print(report[["before_count", "after_count", "change"]].to_string())
    print("\nFollow-up work, with the cause of each recheck")
    paths = affected(report, EDGES)
    print(paths["path"].map(" -> ".join).to_string(index=False))
