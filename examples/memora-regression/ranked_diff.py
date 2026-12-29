# SPDX-License-Identifier: Apache-2.0
"""Show which questions got worse between two retrieval runs. Standard library only, no network."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Iterable, Mapping
from pathlib import Path


def record(
    path: str | Path, cases: Mapping[str, Iterable[str]] | Iterable[str], retrieve: Callable[[str], Iterable[str]]
) -> None:
    """Ask your retriever every question and save the ranked source IDs, one JSON line each.

    Pass {question: [expected source, ...]}, or only the questions if you have no expected sources yet.
    """
    labels = cases if isinstance(cases, Mapping) else {question: None for question in cases}
    rows = []
    for question, expected in labels.items():
        row = {"id": question} if expected is None else {"id": question, "relevant": list(expected)}
        rows.append({**row, "retrieved": list(retrieve(question))})
    Path(path).write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf8")


def _ids(value: object, where: str, *, gaps: bool = False) -> list:
    if not isinstance(value, list):
        raise ValueError(f"{where} must be a list of IDs")
    for item in value:
        if not (isinstance(item, str) and item or type(item) is int or gaps and item is None):
            raise ValueError(f"{where} holds something that is not an ID")
    return [None if item is None else str(item) for item in value]


def _first(row: dict, *names: str) -> object:
    return next((row[name] for name in names if name in row), None)


def load(path: str | Path) -> dict[str, tuple[list | None, list, bool, str | None]]:
    """Read JSON Lines. A line with an "event" other than "question" is skipped (run logs).

    The first item of each row is None when the line names no expected sources at all.
    """
    rows = {}
    for number, line in enumerate(Path(path).read_text(encoding="utf8").splitlines(), 1):
        if not line.strip():
            continue
        row = json.loads(line)
        if not isinstance(row, dict):
            raise ValueError(f"line {number} is not a JSON object")
        if row.get("event", "question") != "question":
            continue
        key, expected = row.get("id"), _first(row, "relevant", "expected", "evidence")
        if not isinstance(key, str) or not key:
            raise ValueError(f"line {number} needs a text id")
        if key in rows:
            raise ValueError(f"line {number} repeats an id")
        abstain, group = row.get("abstain", False), row.get("group", row.get("kind"))
        if type(abstain) is not bool or not (group is None or isinstance(group, str)):
            raise ValueError(f"line {number}: abstain is true or false, group is text")
        if abstain and expected is None:
            expected = []
        wanted = None if expected is None else sorted(set(_ids(expected, f"line {number}: relevant")))
        if abstain and wanted:
            raise ValueError(f"line {number}: a question to abstain on has no expected source")
        ranked = _ids(_first(row, "retrieved", "ranked"), f"line {number}: retrieved", gaps=True)
        rows[key] = (wanted, ranked, abstain, group)
    if not rows:
        raise ValueError("no questions found")
    return rows


def _rank(ranked: list, source: str) -> int | None:
    return ranked.index(source) + 1 if source in ranked else None


def compare(before: dict, after: dict, k: int) -> dict:
    """Compare what each run found in its first k results, question by question."""
    if before.keys() != after.keys():
        raise ValueError("the two runs do not hold the same questions")
    scored, totals = 0, [0.0, 0.0]
    changed = {"worse": [], "better": [], "mixed": [], "lower": []}
    unlabeled, moves = 0, []
    groups: dict[str, dict[str, int]] = {}
    for key, (expected, old, abstain, group) in before.items():
        new = after[key][1]
        labels = after[key][0]
        # Expected sources may be written in one run only.
        if None not in (expected, labels) and expected != labels or after[key][2:] != (abstain, group):
            raise ValueError("the expected sources or labels changed between the two runs")
        expected = labels if expected is None else expected
        if expected is None:
            unlabeled += 1
            top = [[s for s in dict.fromkeys(run[:k]) if s is not None] for run in (old, new)]
            gone, came = ([s for s in top[i] if s not in top[1 - i]] for i in (0, 1))
            if gone or came:
                moves.append({"id": key, "group": group, "gone": gone, "new": came})
            continue
        case = {"id": key, "group": group, "lost": [], "found": [], "lower": []}
        if abstain:
            quiet = [not any(source is not None for source in run[:k]) for run in (old, new)]
            kind = None if quiet[0] == quiet[1] else "worse" if quiet[0] else "better"
            case["abstain"] = True
        elif expected:
            had, has = (set(expected) & set(run[:k]) for run in (old, new))
            scored += 1
            totals[0] += len(had) / len(expected)
            totals[1] += len(has) / len(expected)
            moved = [{"source": s, "before": _rank(old, s), "after": _rank(new, s)} for s in expected]
            case["lost"] = [m for m in moved if m["source"] in had - has]
            case["found"] = [m for m in moved if m["source"] in has - had]
            case["lower"] = [m for m in moved if m["source"] in had & has and m["after"] > m["before"]]
            kind = "mixed" if case["lost"] and case["found"] else "worse" if case["lost"] else None
            kind = kind or ("better" if case["found"] else "lower" if case["lower"] else None)
        else:
            continue
        if group is not None:
            counts = groups.setdefault(group, {"questions": 0, "worse": 0, "better": 0, "mixed": 0, "lower": 0})
            counts["questions"] += 1
            if kind:
                counts[kind] += 1
        if kind:
            changed[kind].append(case)
    abstentions = sum(row[2] for row in before.values())
    if not scored and not abstentions and not unlabeled:
        raise ValueError("no question names an expected source")
    return {
        "k": k, "scored": scored, "abstentions": abstentions, "unlabeled": unlabeled,
        "skipped": len(before) - scored - abstentions - unlabeled,
        "recall_before": round(totals[0] / scored, 4) if scored else None,
        "recall_after": round(totals[1] / scored, 4) if scored else None,
        **changed, "changed": moves, "groups": groups,
    }


# Two made-up questions: one source falls out of the first two results, another one comes in.
DEMO = (
    {"refund window?": (["returns-v2"], ["returns-v2", "faq"], False, None),
     "download an invoice?": (["billing"], ["faq", "terms", "billing"], False, None)},
    {"refund window?": (["returns-v2"], ["returns-v1", "faq", "returns-v2"], False, None),
     "download an invoice?": (["billing"], ["billing", "faq"], False, None)},
)


def _where(rank: int | None) -> str:
    return f"rank {rank}" if rank else "not returned"


def text(result: dict) -> str:
    lines = []
    if result["scored"]:
        lines.append(
            f"recall@{result['k']}: {result['recall_before']} before, {result['recall_after']} after"
            f" ({result['scored']} questions)"
        )
    if result["scored"] or result["abstentions"]:
        lines.append(", ".join(f"{len(result[kind])} {kind}" for kind in ("worse", "better", "mixed", "lower")))
    for kind in ("worse", "mixed", "lower"):
        for case in result[kind]:
            if case.get("abstain"):
                lines.append(f"  WORSE {case['id']}: should abstain, now returns a source")
            for item in case["lower" if kind == "lower" else "lost"]:
                verb = "still found" if kind == "lower" else "lost"
                lines.append(
                    f"  {kind.upper()} {case['id']}: {verb} {item['source']}"
                    f" ({_where(item['before'])} -> {_where(item['after'])})"
                )
    if result["unlabeled"]:
        lines.append(
            f"{len(result['changed'])} of {result['unlabeled']} questions without expected sources"
            f" changed their first {result['k']} results"
        )
        for case in result["changed"]:
            gone, new = (", ".join(case[side]) or "nothing" for side in ("gone", "new"))
            lines.append(f"  CHANGED {case['id']}: gone {gone}; new {new}")
    for name, counts in sorted(result["groups"].items()):
        lines.append(f"  group {name}: {counts['worse'] + counts['mixed']} of {counts['questions']} got worse")
    return "\n".join(lines)


def main(argv: list[str] | None = None, prog: str | None = None) -> int:
    parser = argparse.ArgumentParser(prog=prog, description=__doc__)
    parser.add_argument("before", nargs="?")
    parser.add_argument("after", nargs="?")
    parser.add_argument("--k", type=int, help="how many results reach your model")
    parser.add_argument("--demo", action="store_true", help="show the output on two made-up questions")
    parser.add_argument("--max-lost", type=int, default=0, help="questions allowed to get worse (default 0)")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    if args.demo:
        print(text(compare(*DEMO, 2)))
        return 0
    if args.after is None or args.k is None:
        parser.error("name the two files and --k, or use --demo")
    try:
        if args.k < 1 or args.max_lost < 0:
            raise ValueError("--k must be at least 1 and --max-lost at least 0")
        result = compare(load(args.before), load(args.after), args.k)
    except (ValueError, OSError) as error:
        print(f"Cannot compare: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False) if args.json else text(result))
    return int(len(result["worse"]) + len(result["mixed"]) > args.max_lost)


if __name__ == "__main__":
    sys.exit(main())

