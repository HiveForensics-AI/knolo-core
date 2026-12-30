from __future__ import annotations

import json

from knolo.jsoncanon import Json, digest_json, parse_json
from knolo.kar_eval import BoundInputs, evaluate_bound
from knolo.kar_model import validate_plan


def _valid_plan_json() -> Json:
    plan_json = parse_json(
        json.dumps(
            {
                "version": 1,
                "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
                "frontierMap": {"permits": "F_S"},
                "depth": 2,
                "cardinalityBound": 4,
                "coverageMode": "requirements",
                "requirements": {
                    "F_S": [],
                    "F_O": [],
                    "F_Q": [],
                    "F_T": [],
                    "F_A": [],
                },
                "floors": {
                    "F_S": "0",
                    "F_O": "0",
                    "F_Q": "0",
                    "F_T": "0",
                    "F_A": "0",
                },
                "profile": "minimum-cover",
                "asOf": "2026-06-01",
                "minAuthority": None,
                "bounds": {
                    "maxAnchorNodes": 16,
                    "maxClosureNodes": 64,
                    "maxClosureEdges": 128,
                    "maxFrontierEvidence": 32,
                    "maxRequirementsPerFrontier": 16,
                    "maxEvidenceBindings": 64,
                    "maxCoverVisits": 256,
                },
                "lexical": None,
            }
        )
    )
    assert validate_plan(plan_json) is not None
    return plan_json


def test_evaluate_bound_fails_closed_on_non_string_query_matching_core() -> None:
    plan_input = _valid_plan_json()

    valid_query_result = evaluate_bound(
        BoundInputs(
            image_input=Json.null(),
            graph_input=Json.null(),
            query="hello",
            plan_input=plan_input,
        )
    )
    assert valid_query_result.status == "GRAPH_INVALID"

    for bad_query in (None, 123, b"hello", ["a"], {"q": "x"}):
        result = evaluate_bound(
            BoundInputs(
                image_input=Json.null(),
                graph_input=Json.null(),
                query=bad_query,  # type: ignore[arg-type]
                plan_input=plan_input,
            )
        )
        assert result.status == "PLAN_INVALID"
        assert result.roots.query_root == digest_json(Json.null())
        assert result.evidence_ids == []
        assert result.decision.status == "PLAN_INVALID"


def test_evaluate_bound_handles_none_and_non_json_inputs_like_core_null_coalesce() -> None:
    for bad_val in (None, {"raw": 1}, "not-json", 42):
        result = evaluate_bound(
            BoundInputs(
                image_input=bad_val,  # type: ignore[arg-type]
                graph_input=bad_val,  # type: ignore[arg-type]
                query="hello",
                plan_input=bad_val,  # type: ignore[arg-type]
            )
        )
        assert result.status == "PLAN_INVALID"
        assert result.roots.plan_root == digest_json(Json.null())
        assert result.roots.knowledge_root == digest_json(
            Json.object([("image", Json.null()), ("invalidImage", Json.bool(True))])
        )
        assert result.roots.semantic_root == digest_json(
            Json.object([("graph", Json.null()), ("invalid", Json.bool(True))])
        )
