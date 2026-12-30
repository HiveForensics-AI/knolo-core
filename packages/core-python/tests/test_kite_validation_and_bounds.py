from __future__ import annotations

import copy
import json
import time
from pathlib import Path

import pytest

from knolo import derive_kite_world, replay_kite_certificate
from knolo.jsoncanon import parse_json
from knolo.kite import (
    KiteDerivation,
    _binomial,
    _combinations,
    _parse_certificate,
    _subset_count,
    certificate_json,
)


KITE_PUBLIC_WORLDS = (
    Path(__file__).resolve().parent / "fixtures" / "kite-public-worlds.json"
)


def _base_world() -> dict:
    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    for case in worlds["cases"]:
        world = case["world"]
        if world["completeness"]["declarations"]:
            return copy.deepcopy(world)
    raise AssertionError("expected a public KITE world with completeness declarations")


def test_binomial_and_subset_count_fail_fast_without_bigint_dos():
    t0 = time.monotonic()
    with pytest.raises(ValueError, match="overflow"):
        _binomial(100_000, 50_000)
    with pytest.raises(ValueError, match="overflow"):
        _subset_count(100_000, 50_000)
    assert time.monotonic() - t0 < 0.5

    # Reject negative or boolean counts.
    with pytest.raises(ValueError):
        _binomial(True, 1)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        _binomial(5, -1)
    with pytest.raises(ValueError):
        _subset_count(5, -1)


def test_combinations_is_iterative_and_handles_deep_sizes_without_recursion_error():
    items = list(range(1500))
    # Choosing 1500 of 1500 has exactly 1 combination; recursive walk(start) blows Python stack (~1000).
    result = _combinations(items, 1500)
    assert len(result) == 1
    assert len(result[0]) == 1500
    assert _combinations(items, 0) == [[]]
    with pytest.raises(ValueError):
        _combinations(items, -1)


def test_replay_kite_certificate_handles_non_str_and_deep_json_fail_closed():
    # Non-string inputs must return KiteVerification(False, ...) instead of raising TypeError.
    for bad_world, bad_cert in [
        (None, "{}"),
        (123, "{}"),
        (b"{}", "{}"),
        ("{}", None),
        ("{}", 456),
        ("{}", b"{}"),
    ]:
        res = replay_kite_certificate(bad_world, bad_cert)  # type: ignore[arg-type]
        assert res.ok is False
        assert res.code == "KITE_CERTIFICATE_MISMATCH"

    with pytest.raises(ValueError, match="string"):
        derive_kite_world(None)  # type: ignore[arg-type]

    # Deeply nested JSON must fail closed instead of crashing with RecursionError.
    deep_json = "[" * 2000 + "]" * 2000
    res_deep = replay_kite_certificate(deep_json, "{}")
    assert res_deep.ok is False
    assert res_deep.code == "KITE_CERTIFICATE_MISMATCH"
    with pytest.raises(ValueError):
        derive_kite_world(deep_json)


def test_expect_keys_rejects_comma_key_collision():
    # A crafted key containing a comma must not collide with comma-joined expected field lists.
    crafted = json.dumps(
        {
            "asOf,bounds": None,
            "changes": [],
            "completeness": {"declarations": [], "format": "knolo-kite-completeness-1"},
            "format": "knolo-kite-world-1",
            "obligations": [],
            "question": "q",
            "rules": {
                "completeness": [],
                "conflicts": [],
                "format": "knolo-kite-rules-1",
                "oppose": [],
                "proposition": "p",
                "require": [],
                "support": [],
            },
            "semanticRoot": None,
            "stateRoot": "sha256-" + "0" * 64,
        }
    )
    with pytest.raises(ValueError, match="fields must be"):
        derive_kite_world(crafted)


def test_certificate_json_rejects_bound_exceeded_and_bool_int_fields():
    base = _base_world()
    derived = derive_kite_world(json.dumps(base))

    # BOUND_EXCEEDED / unfinished search must never serialize as a certificate.
    unfinished = copy.deepcopy(base)
    unfinished["bounds"]["maxVariants"] = 0
    bound_res = derive_kite_world(json.dumps(unfinished))
    assert bound_res.verdict == "BOUND_EXCEEDED"
    with pytest.raises(ValueError, match="unfinished search"):
        certificate_json(bound_res)

    # Boolean disguised as int must never produce invalid JSON like "worldsChecked":True.
    bad_bool_int = KiteDerivation(
        verdict=derived.verdict,
        base_world=derived.base_world,
        question=derived.question,
        as_of=derived.as_of,
        state_root=derived.state_root,
        semantic_root=derived.semantic_root,
        agrees=derived.agrees,
        witness=derived.witness,
        worlds_checked=True,  # type: ignore[arg-type]
        variants_checked=derived.variants_checked,
        counterfactual_changes=derived.counterfactual_changes,
        invariance_root=derived.invariance_root,
        negative_collections=derived.negative_collections,
        obligation_ids=derived.obligation_ids,
        source_partitions=derived.source_partitions,
        met=derived.met,
        unmet=derived.unmet,
    )
    with pytest.raises(ValueError):
        certificate_json(bad_bool_int)

    # certificate_json must enforce the exact same invariants as _parse_certificate.
    for overrides in [
        {"worlds_checked": 0, "variants_checked": 0},
        {"worlds_checked": 2, "variants_checked": 1},
        {"invariance_root": ""},
        {"agrees": True, "witness": ["c1"], "counterfactual_changes": 1},
        {"agrees": False, "witness": None, "counterfactual_changes": 0},
        {"agrees": False, "witness": ["c1"], "counterfactual_changes": 2},
        {"agrees": False, "witness": [123], "counterfactual_changes": 1},
    ]:
        bad_derived = KiteDerivation(
            verdict=overrides.get("verdict", derived.verdict),
            base_world=overrides.get("base_world", derived.base_world),
            question=derived.question,
            as_of=derived.as_of,
            state_root=derived.state_root,
            semantic_root=derived.semantic_root,
            agrees=overrides.get("agrees", derived.agrees),
            witness=overrides.get("witness", derived.witness),
            worlds_checked=overrides.get("worlds_checked", derived.worlds_checked),
            variants_checked=overrides.get("variants_checked", derived.variants_checked),
            counterfactual_changes=overrides.get(
                "counterfactual_changes", derived.counterfactual_changes
            ),
            invariance_root=overrides.get("invariance_root", derived.invariance_root),
            negative_collections=derived.negative_collections,
            obligation_ids=derived.obligation_ids,
            source_partitions=derived.source_partitions,
            met=derived.met,
            unmet=derived.unmet,
        )
        with pytest.raises(ValueError):
            certificate_json(bad_derived)


def test_replay_rejects_malformed_certificate_invariants():
    base = _base_world()
    world_str = json.dumps(base)
    derived = derive_kite_world(world_str)
    cert_obj = json.loads(certificate_json(derived))

    # Invalid verdict string.
    bad_verdict = copy.deepcopy(cert_obj)
    bad_verdict["verdict"] = "NOT_A_VERDICT"
    with pytest.raises(ValueError, match="verdict"):
        _parse_certificate(parse_json(json.dumps(bad_verdict)))
    res = replay_kite_certificate(world_str, json.dumps(bad_verdict))
    assert res.ok is False
    assert res.code == "KITE_CERTIFICATE_MISMATCH"

    # Invalid baseWorld label.
    bad_base = copy.deepcopy(cert_obj)
    bad_base["baseWorld"] = "BOGUS_LABEL"
    with pytest.raises(ValueError, match="baseWorld"):
        _parse_certificate(parse_json(json.dumps(bad_base)))
    res = replay_kite_certificate(world_str, json.dumps(bad_base))
    assert res.ok is False
    assert res.code == "KITE_CERTIFICATE_MISMATCH"

    # Inconsistent agrees vs witness.
    bad_witness = copy.deepcopy(cert_obj)
    bad_witness["agrees"] = True
    bad_witness["witness"] = ["chg-1"]
    bad_witness["counterfactualChanges"] = 1
    with pytest.raises(ValueError, match="witness"):
        _parse_certificate(parse_json(json.dumps(bad_witness)))
    res = replay_kite_certificate(world_str, json.dumps(bad_witness))
    assert res.ok is False
    assert res.code == "KITE_CERTIFICATE_MISMATCH"

    # Zero worldsChecked.
    bad_zero = copy.deepcopy(cert_obj)
    bad_zero["worldsChecked"] = 0
    bad_zero["variantsChecked"] = 0
    with pytest.raises(ValueError, match="worldsChecked"):
        _parse_certificate(parse_json(json.dumps(bad_zero)))
    res = replay_kite_certificate(world_str, json.dumps(bad_zero))
    assert res.ok is False
    assert res.code == "KITE_CERTIFICATE_MISMATCH"
