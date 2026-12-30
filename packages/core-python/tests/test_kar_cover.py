"""Regression tests for collision-free KAR cover masks and tie-breaking."""

from __future__ import annotations

from knolo.kar_closure import Admission
from knolo.kar_cover import (
    _Candidate,
    _ScoredCombo,
    _better_exp1,
    _cmp_feasible,
    _mask_key,
    covers_plan,
    select_cover,
)
from knolo.kar_model import AnchorSupplied, Bounds, Plan


def _make_plan(
    requirements: list[tuple[str, list[str]]],
    floors: list[tuple[str, str]],
    *,
    coverage_mode: str = "requirements",
) -> Plan:
    return Plan(
        anchor=AnchorSupplied([]),
        frontier_map=[("requires", "F_S"), ("prohibits", "F_O")],
        depth=1,
        cardinality_bound=2,
        coverage_mode=coverage_mode,
        requirements=requirements,
        floors=floors,
        profile="minimum-cover",
        as_of="2026-06-01",
        min_authority=None,
        bounds=Bounds(8, 8, 8, 8, 8, 8, 32),
        lexical=None,
    )


def test_mask_key_avoids_delimiter_collision_for_plus_and_pipe() -> None:
    plan = _make_plan(
        [("F_S", ["a", "b", "a+b"])],
        [("F_S", "1")],
    )
    admissions = [
        Admission("ev-1", "F_S", True, ["a", "b"]),
        Admission("ev-2", "F_S", True, ["a+b"]),
    ]
    texts = [("ev-1", "a b"), ("ev-2", "a+b")]
    outcome = select_cover(plan, admissions, texts)
    assert outcome.status == "SATISFIED"
    assert outcome.evidence_ids == ["ev-1", "ev-2"]
    assert covers_plan(plan, admissions, texts, ["ev-1", "ev-2"]) is True
    assert covers_plan(plan, admissions, texts, ["ev-1"]) is False

    cross_plan = _make_plan(
        [("F_S", ["a|F_O=x", "a"]), ("F_O", ["x"])],
        [("F_S", "1"), ("F_O", "1")],
    )
    cross_admissions = [
        Admission("ev-1", "F_S", True, ["a|F_O=x"]),
        Admission("ev-2", "F_S", True, ["a"]),
        Admission("ev-2", "F_O", True, ["x"]),
    ]
    cross_outcome = select_cover(
        cross_plan,
        cross_admissions,
        [("ev-1", "one"), ("ev-2", "two")],
    )
    assert cross_outcome.status == "SATISFIED"
    assert cross_outcome.evidence_ids == ["ev-1", "ev-2"]

    nonempty_plan = _make_plan([], [], coverage_mode="nonempty")
    assert _mask_key([], {"F_S,F_O"}, nonempty_plan) != _mask_key([], {"F_S", "F_O"}, nonempty_plan)


def test_combo_tiebreak_distinguishes_nul_containing_ids() -> None:
    left = _ScoredCombo([_Candidate(id="a", tokens=["t"]), _Candidate(id="b\0c", tokens=["u"])], [], [])
    right = _ScoredCombo([_Candidate(id="a\0b", tokens=["t"]), _Candidate(id="c", tokens=["u"])], [], [])
    assert _cmp_feasible(left, right) < 0
    assert _cmp_feasible(right, left) > 0
    assert _better_exp1(left, right) is True
    assert _better_exp1(right, left) is False
