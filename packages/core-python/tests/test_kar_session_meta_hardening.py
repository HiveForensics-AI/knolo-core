"""Regression tests for KAR session metadata depth/key/bytes bounds and verify error handling."""

from __future__ import annotations

import pytest

from knolo import kar_session
from knolo.errors import KarRunError
from knolo.jsoncanon import canonicalize


def test_value_to_json_rejects_excessive_nesting_depth_without_recursion_error() -> None:
    deep: object = "leaf"
    for _ in range(1200):
        deep = [deep]
    with pytest.raises(KarRunError) as exc:
        kar_session._value_to_json(deep)
    assert exc.value.code == "KAR_IMAGE_REJECTED"
    assert "nesting depth" in str(exc.value)

    deep_dict: object = "leaf"
    for _ in range(80):
        deep_dict = {"k": deep_dict}
    with pytest.raises(KarRunError) as exc_dict:
        kar_session._value_to_json(deep_dict)
    assert exc_dict.value.code == "KAR_IMAGE_REJECTED"
    assert "nesting depth" in str(exc_dict.value)


def test_value_to_json_rejects_cycles_and_excessive_nodes() -> None:
    cyclic_list: list[object] = []
    cyclic_list.append(cyclic_list)
    with pytest.raises(KarRunError) as exc:
        kar_session._value_to_json(cyclic_list)
    assert exc.value.code == "KAR_IMAGE_REJECTED"
    assert "cycle" in str(exc.value)

    cyclic_dict: dict[str, object] = {}
    cyclic_dict["self"] = cyclic_dict
    with pytest.raises(KarRunError) as exc_dict:
        kar_session._value_to_json(cyclic_dict)
    assert exc_dict.value.code == "KAR_IMAGE_REJECTED"
    assert "cycle" in str(exc_dict.value)

    huge_list = [0] * (kar_session._MAX_META_NODES + 5)
    with pytest.raises(KarRunError) as exc_nodes:
        kar_session._value_to_json(huge_list)
    assert exc_nodes.value.code == "KAR_IMAGE_REJECTED"
    assert "node count" in str(exc_nodes.value)


def test_value_to_json_rejects_non_string_cbor_dict_keys_and_key_collisions() -> None:
    for bad in (
        {1: "int_key", "1": "str_key"},
        {1: "int_only"},
        {True: "bool_key"},
        {b"raw": "bytes_key"},
        {None: "none_key"},
        {(1, 2): "tuple_key"},
    ):
        with pytest.raises(KarRunError) as exc:
            kar_session._value_to_json(bad)
        assert exc.value.code == "KAR_IMAGE_REJECTED"
        assert "keys must be strings" in str(exc.value)

    class StrSub(str):
        pass

    with pytest.raises(KarRunError) as exc_sub:
        kar_session._value_to_json({StrSub("a"): 1})
    assert exc_sub.value.code == "KAR_IMAGE_REJECTED"


def test_value_to_json_bounds_bytes_expansion_and_cumulative_node_budget() -> None:
    small = kar_session._value_to_json(b"AB")
    assert canonicalize(small) == '{"0":65,"1":66}'

    with pytest.raises(KarRunError) as exc_single:
        kar_session._value_to_json(b"A" * (kar_session._MAX_META_BYTES + 1))
    assert exc_single.value.code == "KAR_IMAGE_REJECTED"
    assert "bytes value exceeds size limit" in str(exc_single.value)

    # Multiple individually valid byte blobs must still respect the cumulative node cap.
    many_blobs = {f"b{i}": b"A" * 4000 for i in range(4)}
    with pytest.raises(KarRunError) as exc_total:
        kar_session._value_to_json(many_blobs)
    assert exc_total.value.code == "KAR_IMAGE_REJECTED"
    assert "node count" in str(exc_total.value)


def test_value_to_json_rejects_lone_surrogates_and_unsupported_values() -> None:
    with pytest.raises(KarRunError) as exc_val:
        kar_session._value_to_json("bad\ud800surrogate")
    assert exc_val.value.code == "KAR_IMAGE_REJECTED"

    with pytest.raises(KarRunError) as exc_key:
        kar_session._value_to_json({"bad\udc00key": "ok"})
    assert exc_key.value.code == "KAR_IMAGE_REJECTED"

    for bad in (1.5, float("nan"), float("inf"), -0.0, object()):
        with pytest.raises(KarRunError) as exc_bad:
            kar_session._value_to_json(bad)
        assert exc_bad.value.code == "KAR_IMAGE_REJECTED"


def test_verify_kar_v5_catches_kar_run_error_from_evaluation_from(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sentinel = object()
    monkeypatch.setattr(kar_session, "_open_session", lambda *_args: sentinel)

    def boom(_session: object, _prop: str) -> object:
        raise KarRunError("KAR_EVAL_FAILED", "synthetic evaluation error")

    monkeypatch.setattr(kar_session, "_evaluation_from", boom)

    verdict = kar_session.verify_kar_v5(b"img", "{}", "prop", "{}", "{}")
    assert verdict.ok is False
    assert verdict.code == "KAR_EVAL_FAILED"
    assert verdict.reason == "synthetic evaluation error"
    assert verdict.status is None


def test_verify_kar_v5_rejects_invalid_proposition_without_uncaught_exception(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sentinel = object()
    monkeypatch.setattr(kar_session, "_open_session", lambda *_args: sentinel)
    verdict = kar_session.verify_kar_v5(b"img", "{}", "bad\ud800prop", "{}", "{}")
    assert verdict.ok is False
    assert verdict.code == "KAR_PLAN_INVALID"
    assert verdict.status is None
