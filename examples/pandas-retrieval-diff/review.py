"""Read-only CLI for an agent comparing pinned local Knolo evidence."""

import argparse
import base64
import json
from pathlib import Path

import pandas as pd
from knolo import InvalidKnowledgeImageError

from retrieval_diff import Snapshot, affected, compare


def unique_fields(pairs):
    # A duplicate "edges" member can silently discard downstream work.
    record = dict(pairs)
    if len(record) != len(pairs):
        raise ValueError("Duplicate field in review plan")
    return record


def snapshot(path, pin):
    data = path.read_bytes()
    if path.suffix == ".base64":
        data = base64.b64decode(b"".join(data.split()), validate=True)
    return Snapshot(data, pin["sha256"], pin["state_root"])


def rows(items, keys):
    if not isinstance(items, list) or any(
        not isinstance(item, dict) or item.keys() != set(keys) for item in items
    ):
        raise ValueError(f"Expected a list of records with fields {keys}")
    return pd.DataFrame(items, columns=keys)


def load_plan(plan):
    if not isinstance(plan, dict) or plan.keys() != {"before", "after", "checks", "edges"}:
        raise ValueError("Expected before, after, checks and edges")
    for role in ("before", "after"):
        pin = plan[role]
        if not isinstance(pin, dict) or pin.keys() != {"sha256", "state_root"}:
            raise ValueError(f"Expected sha256 and state_root for {role}")
    queries = rows(plan["checks"], ["task", "eql"]).set_index("task")["eql"]
    edges = rows(plan["edges"], ["upstream", "downstream"])
    return queries, edges


def review(before, after, plan):
    queries, edges = load_plan(plan)
    report = compare(queries, snapshot(before, plan["before"]), snapshot(after, plan["after"]))
    paths = affected(report, edges)
    return {
        "checks": report.reset_index().to_dict(orient="records"),
        "recheck": paths["task"].drop_duplicates().tolist(),
        "causes": paths.to_dict(orient="records"),
        "uncovered_rows": [i for i, count in enumerate(report.after_count) if not count],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("plan", type=Path)
    args = parser.parse_args()
    try:
        plan = json.loads(args.plan.read_text(encoding="utf-8"), object_pairs_hook=unique_fields)
        result = review(args.before, args.after, plan)
    except (OSError, ValueError, TypeError, InvalidKnowledgeImageError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, allow_nan=False, indent=2))
