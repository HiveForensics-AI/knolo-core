"""Metadata integers in selected KAR evidence keep every digit."""

from __future__ import annotations

import json
from pathlib import Path

from knolo import evaluate_kar_v5, verify_kar_v5
from knolo.jsoncanon import canonicalize, parse_json

ROOT = Path(__file__).resolve().parents[3]
CASE = ROOT / "conformance/kar/metadata-integers-v1/case.json"


def test_large_metadata_integers_match_the_typescript_projection() -> None:
    case = json.loads(CASE.read_text(encoding="utf-8"))
    inputs = (
        bytes.fromhex(case["imageHex"]),
        json.dumps(case["sidecar"]),
        case["proposition"],
        json.dumps(case["plan"]),
    )
    evaluation = evaluate_kar_v5(*inputs)
    assert evaluation.status == "SATISFIED"
    metadata = parse_json(evaluation.json).get("selectedEvidence").as_array()[0].get("metadata")
    expected = parse_json(json.dumps(case["metadata"]))
    assert canonicalize(metadata) == canonicalize(expected)
    assert verify_kar_v5(*inputs, evaluation.json).ok
