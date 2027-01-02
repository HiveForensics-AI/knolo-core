"""Regression tests for fail-closed floor_micros handling on oversized and non-ASCII inputs."""

from __future__ import annotations

import pytest

from knolo.jsoncanon import parse_json
from knolo.kar_model import floor_micros, validate_plan

MAX_SAFE = 9_007_199_254_740_991


def test_floor_micros_rejects_oversized_ascii_digits_without_value_error() -> None:
    assert floor_micros("1" + ("0" * 5000)) is None
    assert floor_micros("9" * 5000) is None
    assert floor_micros(str(MAX_SAFE + 1)) is None
    assert floor_micros("1.") is None
    assert floor_micros(".5") is None
    assert floor_micros("1.1234567") is None


def test_floor_micros_handles_long_leading_zeros_matching_ts_parity() -> None:
    assert floor_micros(("0" * 5000) + "1") == 1_000_000
    assert floor_micros("0" * 5000) == 0
    assert floor_micros(("0" * 5000) + "1.25") == 1_250_000
    assert floor_micros(f"{MAX_SAFE}.999999") == MAX_SAFE * 1_000_000 + 999_999


@pytest.mark.parametrize(
    "raw",
    [
        "\u00b2",
        "\u0661",
        "1.\u0661",
        "1.\u00b2",
        "\uff11",
    ],
)
def test_floor_micros_rejects_non_ascii_digits_fail_closed(raw: str) -> None:
    assert floor_micros(raw) is None


def test_validate_plan_fails_closed_on_5001_digit_floor() -> None:
    huge_floor = "1" + ("0" * 5000)
    plan_json = parse_json(
        '{"version":"kar-plan-1","graphRoot":"'
        + ("a" * 64)
        + '","anchor":{"mode":"recompute","procedure":"member-id-v1"},'
        '"requirements":{"F_S":["r1"],"F_C":[],"F_T":[],"F_E":[]},'
        '"floors":{"F_S":"'
        + huge_floor
        + '","F_C":"0","F_T":"0","F_E":"0"},'
        '"profile":"minimum-cover","cardinalityBound":1,'
        '"bounds":{"maxAnchorNodes":10,"maxClosureNodes":10,"maxClosureEdges":10,'
        '"maxFrontierEvidence":10,"maxRequirementsPerFrontier":10,'
        '"maxEvidenceBindings":10,"maxCoverVisits":10}}'
    )
    assert validate_plan(plan_json) is None
