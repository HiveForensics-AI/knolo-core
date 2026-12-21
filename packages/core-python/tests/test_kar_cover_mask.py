"""Regression tests for collision-free candidate masks in KAR minimum-cover."""

from __future__ import annotations

import json

from knolo.jsoncanon import parse_json
from knolo.kar_closure import Admission
from knolo.kar_cover import covers_plan, select_cover
from knolo.kar_eval import BoundInputs, evaluate_bound
from knolo.kar_model import FRONTIERS, AnchorRecompute, Bounds, Plan, prepare_graph, prepare_image


def _plan(reqs: dict[str, list[str]], floors: dict[str, str], k: int = 2, mode: str = "requirements") -> Plan:
    return Plan(
        anchor=AnchorRecompute("member-id-v1"), frontier_map=[], depth=1, cardinality_bound=k,
        coverage_mode=mode, requirements=[(f, reqs.get(f, [])) for f in FRONTIERS],
        floors=[(f, floors.get(f, "0")) for f in FRONTIERS], profile="minimum-cover",
        as_of="2026-01-01", min_authority=None, bounds=Bounds(16, 16, 16, 16, 16, 16, 1000),
        lexical=None,
    )


def test_minimum_cover_preserves_distinct_requirement_ids_containing_plus() -> None:
    plan = _plan({"F_S": ["a", "b+c", "a+b", "c"]}, {"F_S": "1"})
    admissions = [Admission("ev-1", "F_S", True, ["a", "b+c"]), Admission("ev-2", "F_S", True, ["a+b", "c"])]
    texts = [("ev-1", "alpha"), ("ev-2", "beta")]
    assert covers_plan(plan, admissions, texts, ["ev-1", "ev-2"]) is True
    outcome = select_cover(plan, admissions, texts)
    assert outcome.status == "SATISFIED"
    assert outcome.evidence_ids == ["ev-1", "ev-2"]
    assert outcome.decision.cardinality == 2


def test_minimum_cover_preserves_cross_frontier_pipe_and_equals_masks() -> None:
    plan = _plan({"F_S": ["x|F_O=y", "x"], "F_O": ["y"]}, {"F_S": "1", "F_O": "1"})
    admissions = [
        Admission("ev-1", "F_S", True, ["x|F_O=y"]),
        Admission("ev-2", "F_S", True, ["x"]),
        Admission("ev-2", "F_O", True, ["y"]),
    ]
    outcome = select_cover(plan, admissions, [("ev-1", "alpha"), ("ev-2", "beta")])
    assert outcome.status == "SATISFIED"
    assert outcome.evidence_ids == ["ev-1", "ev-2"]


def test_minimum_cover_keeps_optimal_cardinality_and_deduplicates_true_duplicates() -> None:
    plan = _plan({"F_S": ["a", "b+c", "a+b", "c"]}, {"F_S": "1"}, k=3)
    admissions = [
        Admission("ev-1", "F_S", True, ["a", "b+c"]),
        Admission("ev-2b", "F_S", True, ["a+b", "c"]),
        Admission("ev-2a", "F_S", True, ["a+b", "c"]),
        Admission("ev-3", "F_S", True, ["a+b"]),
        Admission("ev-4", "F_S", True, ["c"]),
    ]
    outcome = select_cover(plan, admissions, [(a.evidence_id, a.evidence_id) for a in admissions])
    assert outcome.status == "SATISFIED"
    assert outcome.evidence_ids == ["ev-1", "ev-2a"]
    assert outcome.decision.cardinality == 2


def test_minimum_cover_nonempty_and_evaluate_bound_roundtrip() -> None:
    nonempty = select_cover(
        _plan({}, {"F_S": "1"}, k=1, mode="nonempty"),
        [Admission("ev-b", "F_S", True, []), Admission("ev-a", "F_S", True, [])],
        [("ev-b", "b"), ("ev-a", "a")],
    )
    assert nonempty.status == "SATISFIED" and nonempty.evidence_ids == ["ev-a"]

    prepared = prepare_image([("ev-1", "alpha"), ("ev-2", "beta")])
    graph_json = parse_json(json.dumps({
        "version": 1, "knowledgeRoot": prepared.knowledge_root, "provenance": {"producer": "t"},
        "nodes": [{"id": "n0"}, {"id": "n1"}, {"id": "n2"}],
        "relations": [
            {"id": "r1", "from": "n0", "relation": "supports", "to": "n1"},
            {"id": "r2", "from": "n0", "relation": "supports", "to": "n2"},
        ],
        "bindings": [
            {"id": "b1", "nodeId": "n1", "evidenceId": "ev-1", "requirements": ["a", "b+c"]},
            {"id": "b2", "nodeId": "n2", "evidenceId": "ev-2", "requirements": ["a+b", "c"]},
        ],
    }))
    bounds = {k: 16 for k in ("maxAnchorNodes", "maxClosureNodes", "maxClosureEdges", "maxFrontierEvidence", "maxRequirementsPerFrontier", "maxEvidenceBindings")}
    bounds["maxCoverVisits"] = 1000
    plan_json = parse_json(json.dumps({
        "version": 1, "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
        "frontierMap": {"supports": "F_S"}, "depth": 1, "cardinalityBound": 2,
        "coverageMode": "requirements", "profile": "minimum-cover", "asOf": "2026-01-01",
        "requirements": {f: (["a", "b+c", "a+b", "c"] if f == "F_S" else []) for f in FRONTIERS},
        "floors": {f: ("1" if f == "F_S" else "0") for f in FRONTIERS},
        "minAuthority": None, "bounds": bounds, "lexical": None,
    }))
    res = evaluate_bound(BoundInputs(parse_json("null"), graph_json, "n0", plan_json, prepared, prepare_graph(graph_json)))
    assert res.status == "SATISFIED" and res.evidence_ids == ["ev-1", "ev-2"]
