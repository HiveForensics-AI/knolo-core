from __future__ import annotations

import time
import unittest
from unittest.mock import patch

from knolo import kar_cover
from knolo.kar_closure import Admission
from knolo.kar_cover import _build_candidates, select_cover
from knolo.kar_model import FRONTIERS, AnchorRecompute, Bounds, Plan


def _make_plan(profile: str = "minimum-cover", coverage_mode: str = "requirements") -> Plan:
    return Plan(
        anchor=AnchorRecompute("member-id-v1"),
        frontier_map=[("supports", "F_S")],
        depth=1,
        cardinality_bound=2,
        coverage_mode=coverage_mode,
        requirements=[(f, ["r1"] if f == "F_S" else []) for f in FRONTIERS],
        floors=[(f, "1" if f == "F_S" else "0") for f in FRONTIERS],
        profile=profile,
        as_of="2026-12-26",
        min_authority=None,
        bounds=Bounds(
            max_anchor_nodes=100,
            max_closure_nodes=100,
            max_closure_edges=100,
            max_frontier_evidence=10000,
            max_requirements_per_frontier=100,
            max_evidence_bindings=10000,
            max_cover_visits=10000,
        ),
        lexical=None,
    )


class TestKarCoverPerf(unittest.TestCase):
    def test_build_candidates_skips_tokenization_outside_redundancy_profile(self):
        plan_min = _make_plan(profile="minimum-cover")
        plan_exp = _make_plan(profile="exp1-lexicographic")
        plan_red = _make_plan(profile="minimum-cover-redundancy-v1")
        admissions = [Admission("ev1", "F_S", True, ["r1"])]
        texts = [("ev1", "alpha beta gamma")]

        with patch.object(kar_cover, "_ascii_tokens", wraps=kar_cover._ascii_tokens) as spy:
            cand_min = _build_candidates(plan_min, admissions, texts)
            self.assertEqual(cand_min[0].tokens, [])
            cand_exp = _build_candidates(plan_exp, admissions, texts)
            self.assertEqual(cand_exp[0].tokens, [])
            self.assertEqual(spy.call_count, 0)

            cand_red = _build_candidates(plan_red, admissions, texts)
            self.assertEqual(cand_red[0].tokens, ["alpha", "beta", "gamma"])
            self.assertEqual(spy.call_count, 1)

    def test_build_candidates_merges_frontiers_and_requirements_preserving_order(self):
        plan = _make_plan(profile="minimum-cover-redundancy-v1")
        admissions = [
            Admission("ev2", "F_S", True, ["r1"]),
            Admission("ev1", "F_S", False, ["r1"]),  # inapplicable ignored
            Admission("ev2", "F_O", True, ["o1"]),
            Admission("ev2", "F_S", True, ["r2"]),
            Admission("ev1", "F_S", True, ["r1"]),
        ]
        texts = [("ev1", "First doc"), ("ev2", "Second doc")]
        candidates = _build_candidates(plan, admissions, texts)
        self.assertEqual([c.id for c in candidates], ["ev1", "ev2"])
        ev2 = candidates[1]
        self.assertEqual(ev2.nonempty, {"F_S", "F_O"})
        self.assertEqual(ev2.requirements, [("F_S", {"r1", "r2"}), ("F_O", {"o1"})])
        self.assertEqual(ev2.tokens, ["second", "doc"])

    def test_select_cover_scales_linearly_with_many_admissions(self):
        n = 4000
        plan = _make_plan(profile="minimum-cover")
        admissions = [Admission(f"ev{i:05d}", "F_S", True, ["r1"]) for i in range(n)]
        texts = [(f"ev{i:05d}", f"evidence text {i}") for i in range(n)]

        t0 = time.perf_counter()
        outcome = select_cover(plan, admissions, texts)
        elapsed = time.perf_counter() - t0

        self.assertEqual(outcome.status, "SATISFIED")
        self.assertEqual(outcome.evidence_ids, ["ev00000"])
        self.assertLess(elapsed, 0.5, f"expected linear candidate build (<0.5s), took {elapsed:.3f}s")


if __name__ == "__main__":
    unittest.main()
