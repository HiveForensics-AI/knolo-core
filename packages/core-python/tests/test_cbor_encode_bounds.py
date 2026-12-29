"""Parity regressions for canonical V5 CBOR encoding bounds and depth limits."""

from __future__ import annotations

import pytest

from knolo.v5 import (
    InvalidKnowledgeImageError,
    _MAX_CBOR_DEPTH,
    _cbor_encode,
    _decode_canonical_cbor,
)


def _nested_list(depth: int) -> list:
    value: list = []
    for _ in range(depth - 1):
        value = [value]
    return value


def _nested_dict(depth: int) -> dict:
    value: dict = {}
    for _ in range(depth - 1):
        value = {"k": value}
    return value


def test_cbor_encode_accepts_64_bit_boundaries_and_rejects_overflow() -> None:
    for valid in (0, 23, 24, 2**64 - 1, -1, -(2**64)):
        encoded = _cbor_encode(valid)
        assert _decode_canonical_cbor(encoded) == valid

    for overflow in (2**64, 2**80, -(2**64) - 1, -(2**80)):
        with pytest.raises(InvalidKnowledgeImageError, match="64-bit"):
            _cbor_encode(overflow)


def test_cbor_encode_enforces_max_cbor_depth_like_decoder() -> None:
    at_limit_list = _nested_list(_MAX_CBOR_DEPTH)
    assert _decode_canonical_cbor(_cbor_encode(at_limit_list)) == at_limit_list

    at_limit_dict = _nested_dict(_MAX_CBOR_DEPTH)
    assert _decode_canonical_cbor(_cbor_encode(at_limit_dict)) == at_limit_dict

    with pytest.raises(InvalidKnowledgeImageError, match="nesting"):
        _cbor_encode(_nested_list(_MAX_CBOR_DEPTH + 1))

    with pytest.raises(InvalidKnowledgeImageError, match="nesting"):
        _cbor_encode(_nested_dict(_MAX_CBOR_DEPTH + 1))


def test_cbor_encode_rejects_non_string_map_keys() -> None:
    with pytest.raises(InvalidKnowledgeImageError, match="map keys"):
        _cbor_encode({1: "a"})  # type: ignore[dict-item]
