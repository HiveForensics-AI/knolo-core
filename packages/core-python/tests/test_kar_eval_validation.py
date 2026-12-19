from __future__ import annotations

import json

from knolo.jsoncanon import Json, digest_json, parse_json
from knolo.kar_eval import BoundInputs, evaluate_bound


def _valid_plan_json() -> Json:
    return parse_json(
        json.dumps(
            {
                "version": "kar-1",
                "profile": "strict",
                "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
                "frontiers": {
                    "claim": "supports",
                    "exception": "excepts",
                    "scope": "scopes",
                    "authority": "authorizes",
                },
                "depth": 2,
                "cardinalityBound": 4,
                "coverageMode": "any",
                "bounds": {
                    "maxAnchorNodes": 16,
                    "maxClosureNodes": 64,
                    "maxClosureEdges": 128,
                    "maxFrontierEvidence": 32,
                    "maxRequirementsPerFrontier": 16,
                    "maxEvidenceBindings": 64,
                    "maxCoverVisits": 256,
                },
            }
        )
    )


def test_evaluate_bound_fails_closed_on_non_string_query_matching_core():
    plan_input = _valid_plan_json()
    for bad_query in (None, 123, ["a"], {"q": "x"}):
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


def test_evaluate_bound_handles_none_json_inputs_like_core_null_coalesce():
    result = evaluate_bound(
        BoundInputs(
            image_input=None,  # type: ignore[arg-type]
            graph_input=None,  # type: ignore[arg-type]
            query="hello",
            plan_input=None,  # type: ignore[arg-type]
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
