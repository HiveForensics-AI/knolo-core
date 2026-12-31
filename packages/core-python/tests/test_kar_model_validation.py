"""Validation hardening tests for Python KAR model parity with TypeScript."""

from __future__ import annotations

import json

from knolo.jsoncanon import parse_json
from knolo.kar_model import floor_micros, prepare_graph, validate_plan


def _sample_graph(binding_overrides: dict | None = None) -> dict:
    binding = {
        "id": "b1",
        "nodeId": "n1",
        "evidenceId": "e1",
        "requirements": ["r1"],
        "authority": 1,
        "validFrom": "2026-01-01",
        "validUntil": "2026-12-31",
    }
    if binding_overrides:
        binding.update(binding_overrides)
    return {
        "version": 1,
        "knowledgeRoot": "sha256-" + ("a" * 64),
        "provenance": {"producer": "test"},
        "nodes": [{"id": "n1"}],
        "relations": [],
        "bindings": [binding],
    }


def _sample_plan(overrides: dict | None = None) -> dict:
    plan = {
        "version": 1,
        "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
        "frontierMap": {"supports": "F_S"},
        "depth": 2,
        "cardinalityBound": 3,
        "coverageMode": "requirements",
        "requirements": {
            "F_S": ["r1"],
            "F_O": [],
            "F_Q": [],
            "F_T": [],
            "F_A": [],
        },
        "floors": {
            "F_S": "1",
            "F_O": "0",
            "F_Q": "0",
            "F_T": "0",
            "F_A": "0",
        },
        "profile": "minimum-cover",
        "asOf": "2026-06-15",
        "minAuthority": 1,
        "bounds": {
            "maxAnchorNodes": 10,
            "maxClosureNodes": 10,
            "maxClosureEdges": 10,
            "maxFrontierEvidence": 10,
            "maxRequirementsPerFrontier": 10,
            "maxEvidenceBindings": 10,
            "maxCoverVisits": 100,
        },
        "lexical": None,
    }
    if overrides:
        plan.update(overrides)
    return plan


def test_floor_micros_rejects_trailing_dot_and_non_ascii_digits() -> None:
    assert floor_micros("0") == 0
    assert floor_micros("1") == 1_000_000
    assert floor_micros("0.5") == 500_000
    assert floor_micros("0.123456") == 123_456

    for bad in ("1.", ".5", ".", "", "0.1234567", "\u00b2", "0.\u00b2", "\u0661", "0.\u0661"):
        assert floor_micros(bad) is None, f"expected None for {bad!r}"


def test_dates_and_binding_authority_enforce_ascii_digits_and_safe_int_bounds() -> None:
    # Valid ASCII dates and safe integer authority still succeed.
    assert prepare_graph(parse_json(json.dumps(_sample_graph()))) is not None
    assert validate_plan(parse_json(json.dumps(_sample_plan()))) is not None

    # Non-ASCII digits and impossible calendar dates must fail closed.
    arabic_date = "\u0662\u0660\u0662\u0666-\u0660\u0661-\u0660\u0661"
    superscript_date = "\u00b2\u2070\u00b2\u2076-\u2070\u00b9-\u2070\u00b9"
    for bad_date in (
        arabic_date,
        superscript_date,
        "2026-00-01",
        "2026-13-01",
        "2026-02-30",
        "2025-02-29",
        "2026-04-31",
    ):
        assert prepare_graph(parse_json(json.dumps(_sample_graph({"validFrom": bad_date})))) is None
        assert prepare_graph(parse_json(json.dumps(_sample_graph({"validUntil": bad_date})))) is None
        assert validate_plan(parse_json(json.dumps(_sample_plan({"asOf": bad_date})))) is None

    # Leap-day Feb 29 on a leap year remains valid.
    assert validate_plan(parse_json(json.dumps(_sample_plan({"asOf": "2024-02-29"})))) is not None

    # Trailing-dot and non-ASCII floors in plans must fail closed.
    for bad_floor in ("1.", "\u00b2", "\u0661", "0.\u0665"):
        floors = {"F_S": bad_floor, "F_O": "0", "F_Q": "0", "F_T": "0", "F_A": "0"}
        assert validate_plan(parse_json(json.dumps(_sample_plan({"floors": floors})))) is None

    # Binding authority beyond JS MAX_SAFE_INTEGER must fail closed to match minAuthority.
    assert prepare_graph(parse_json(json.dumps(_sample_graph({"authority": 9007199254740991})))) is not None
    assert prepare_graph(parse_json(json.dumps(_sample_graph({"authority": -9007199254740991})))) is not None
    assert prepare_graph(parse_json(json.dumps(_sample_graph({"authority": 9007199254740992})))) is None
    assert prepare_graph(parse_json(json.dumps(_sample_graph({"authority": -9007199254740992})))) is None


def test_dates_and_floors_match_typescript_at_the_edges() -> None:
    # TypeScript accepts the year 0000, which is a leap year.
    for good_date in ("0000-01-01", "0000-02-29", "0001-01-01", "9999-12-31"):
        assert validate_plan(parse_json(json.dumps(_sample_plan({"asOf": good_date})))) is not None
    for bad_date in ("0000-02-30", "0000-00-00", "0001-02-29"):
        assert validate_plan(parse_json(json.dumps(_sample_plan({"asOf": bad_date})))) is None

    # int() raises on more than 4300 digits.
    assert floor_micros("0" * 5000 + "1") == 1_000_000
    assert floor_micros("9" * 5000) is None
    assert floor_micros("9007199254740991") == 9007199254740991 * 1_000_000
    assert floor_micros("9007199254740992") is None
