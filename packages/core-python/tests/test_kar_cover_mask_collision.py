from knolo.kar_closure import Admission
from knolo.kar_cover import select_cover
from knolo.kar_model import AnchorRecompute, Bounds, Plan

def test_minimum_cover_pool_does_not_collide_requirement_names_containing_plus_or_pipe():
    plan = Plan(
        anchor=AnchorRecompute(procedure="member-id-v1"),
        frontier_map=[("supports", "F_S")],
        depth=1,
        cardinality_bound=2,
        coverage_mode="requirements",
        requirements=[("F_S", ["a+b", "a", "b"]), ("F_O", []), ("F_Q", []), ("F_T", []), ("F_A", [])],
        floors=[("F_S", "1"), ("F_O", "0"), ("F_Q", "0"), ("F_T", "0"), ("F_A", "0")],
        profile="minimum-cover",
        as_of="2026-06-01",
        min_authority=None,
        bounds=Bounds(4, 16, 16, 16, 8, 16, 100),
        lexical=None,
    )
    admissions = [
        Admission(evidence_id="e1", frontier="F_S", applicable=True, requirements=["a+b"]),
        Admission(evidence_id="e2", frontier="F_S", applicable=True, requirements=["a", "b"]),
    ]
    outcome = select_cover(plan, admissions, [("e1", "x"), ("e2", "y")])
    assert outcome.status == "SATISFIED"
    assert sorted(outcome.evidence_ids) == ["e1", "e2"]
