"""Regression tests for IEEE-754 safe integer bounds in knolo.jsoncanon."""

from __future__ import annotations

import pytest

from knolo.jsoncanon import JsonError, canonicalize, digest_json, parse_json

MAX_SAFE = 9_007_199_254_740_991


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("0", 0),
        ("-0", 0),
        (str(MAX_SAFE), MAX_SAFE),
        (str(-MAX_SAFE), -MAX_SAFE),
        (f"{MAX_SAFE}.0", MAX_SAFE),
        (f"-{MAX_SAFE}.0", -MAX_SAFE),
        ("1e15", 1_000_000_000_000_000),
    ],
)
def test_parse_json_accepts_ieee754_safe_integers(raw: str, expected: int) -> None:
    parsed = parse_json(raw)
    assert parsed.as_int() == expected
    assert canonicalize(parsed) == str(expected)


@pytest.mark.parametrize(
    "raw",
    [
        str(MAX_SAFE + 1),
        str(-(MAX_SAFE + 1)),
        str(MAX_SAFE + 2),
        str(-(MAX_SAFE + 2)),
        "9223372036854775807",
        "-9223372036854775808",
        f"{MAX_SAFE + 1}.0",
        f"-{MAX_SAFE + 1}.0",
        "1e16",
        "1" + ("0" * 5000),
        '{"minAuthority":9007199254740993}',
    ],
)
def test_parse_json_rejects_integers_outside_safe_range(raw: str) -> None:
    with pytest.raises(JsonError, match="safe integers"):
        parse_json(raw)


def test_digest_json_matches_canonical_safe_int_boundary() -> None:
    digest = digest_json(parse_json('{"n":9007199254740991}'))
    assert digest.startswith("sha256-")
    assert len(digest) == 71
