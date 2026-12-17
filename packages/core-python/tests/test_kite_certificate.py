"""Regression tests for KITE BOUND_EXCEEDED metadata and certificate validation."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from knolo import derive_kite_world, replay_kite_certificate
from knolo.jsoncanon import parse_json
from knolo.kite import _parse_certificate, certificate_json

KITE_PUBLIC_WORLDS = (
    Path(__file__).resolve().parent / "fixtures" / "kite-public-worlds.json"
)


def _sample_world() -> dict:
    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    for case in worlds["cases"]:
        world = case["world"]
        if derive_kite_world(json.dumps(world)).verdict != "BOUND_EXCEEDED":
            return copy.deepcopy(world)
    raise AssertionError("expected a non-BOUND_EXCEEDED public KITE world")


def test_bound_exceeded_preserves_world_identity_and_refuses_certificate_json() -> None:
    world = _sample_world()
    obligation_id = world["obligations"][0]["id"]
    world["changes"] = [
        {"id": "chg-1", "kind": "retract", "obligationId": obligation_id},
        {"id": "chg-2", "kind": "amend", "obligationId": obligation_id},
    ]
    world["bounds"]["maxCounterfactualChanges"] = 2
    world["bounds"]["maxVariants"] = 1

    derived = derive_kite_world(json.dumps(world))
    assert derived.verdict == "BOUND_EXCEEDED"
    assert derived.base_world is None
    assert derived.invariance_root is None
    assert derived.question == world["question"]
    assert derived.as_of == world["asOf"]
    assert derived.state_root == world["stateRoot"]
    assert derived.semantic_root == world["semanticRoot"]

    with pytest.raises(ValueError, match="unfinished search is not a certificate"):
        certificate_json(derived)


def test_parse_certificate_rejects_unknown_verdict_label_and_empty_text() -> None:
    world = _sample_world()
    derived = derive_kite_world(json.dumps(world))
    cert = json.loads(certificate_json(derived))

    bad_verdict = copy.deepcopy(cert)
    bad_verdict["verdict"] = "NOT_A_VERDICT"
    with pytest.raises(ValueError, match="verdict"):
        _parse_certificate(parse_json(json.dumps(bad_verdict)))

    bad_base = copy.deepcopy(cert)
    bad_base["baseWorld"] = "NOT_A_WORLD_LABEL"
    with pytest.raises(ValueError, match="base world"):
        _parse_certificate(parse_json(json.dumps(bad_base)))

    for field in ("question", "stateRoot", "invarianceRoot"):
        empty_field = copy.deepcopy(cert)
        empty_field[field] = ""
        with pytest.raises(ValueError, match="missing"):
            _parse_certificate(parse_json(json.dumps(empty_field)))

    for optional_field in ("asOf", "semanticRoot"):
        empty_optional = copy.deepcopy(cert)
        empty_optional[optional_field] = ""
        with pytest.raises(ValueError, match="missing"):
            _parse_certificate(parse_json(json.dumps(empty_optional)))

    replayed = replay_kite_certificate(json.dumps(world), json.dumps(bad_verdict))
    assert not replayed.ok
    assert replayed.code == "KITE_CERTIFICATE_MISMATCH"
