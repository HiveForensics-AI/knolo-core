"""Offline smoke and regression tests. Uses the real checked-in V5 images."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
import unittest
from dataclasses import replace
from unittest.mock import patch

import pandas as pd
from knolo import InvalidKnowledgeImageError, query_knowledge_image_v5

from demo import BASE, CANDIDATE, EDGES, EXAMPLE, NEW, OLD, PLAN, QUERIES
from retrieval_diff import _change, _evidence, affected, compare


class TestReview(unittest.TestCase):
    def test_equal_coverage_hides_a_loss(self):
        report = compare(QUERIES, BASE, CANDIDATE)
        self.assertEqual(report.change.tolist(), ["lost", "changed", "gained", "empty"])
        self.assertEqual(report.before_count.tolist(), [1, 2, 0, 0])
        self.assertEqual(report.after_count.tolist(), [0, 2, 1, 0])
        self.assertTrue(report.before_state.eq(BASE.state_root).all())
        self.assertTrue(report.after_state.eq(CANDIDATE.state_root).all())
        self.assertNotEqual(report.loc["citations", "before_hits"], report.loc["citations", "after_hits"])
        for text in ("gamma", "omega", "beta", "FROM agents"):
            self.assertNotIn(text, report.to_json())

    def test_same_image_has_no_changes(self):
        report = compare(QUERIES, BASE, BASE)
        self.assertEqual(report.change.tolist(), ["stable", "stable", "empty", "empty"])
        self.assertTrue(report.before_result.equals(report.after_result))
        self.assertTrue(affected(report, EDGES).empty)

    def test_duplicate_labels_and_repeated_questions(self):
        work = pd.Series([QUERIES.iloc[0], QUERIES.iloc[2], QUERIES.iloc[0]],
                         index=["same"] * 3)
        original = work.copy()
        with patch("retrieval_diff.query_knowledge_image_v5", wraps=query_knowledge_image_v5) as query:
            report = compare(work, BASE, CANDIDATE)
            self.assertEqual(query.call_count, 4)
        pd.testing.assert_series_equal(work, original)
        self.assertTrue(report.index.equals(work.index))
        self.assertEqual(report.change.tolist(), ["lost", "gained", "lost"])
        self.assertEqual(affected(report, EDGES).row.tolist(), [0, 1, 2])

    def test_join_support_and_rank_are_evidence(self):
        image = CANDIDATE.mount()
        result = query_knowledge_image_v5(
            image, "FROM source JOIN chunk ON meta.namespace = meta.namespace"
        )
        self.assertEqual(len(result.hits), 2)
        self.assertEqual(len(result.hits[0].joined_object_ids), 2)
        report = compare(pd.Series(["FROM source JOIN chunk ON meta.namespace = meta.namespace"]),
                         BASE, CANDIDATE)
        self.assertEqual([len(joined) for _, joined in report.before_hits[0]], [1, 1])
        self.assertEqual([len(joined) for _, joined in report.after_hits[0]], [2, 2])
        self.assertEqual(report.after_result[0], result.result_root)
        # Exercise comparison semantics separately from V5 verification.
        ranked = _evidence(result)
        self.assertEqual(_change(ranked, ranked[::-1]), "changed")
        no_support = tuple((obj, ()) for obj, _ in ranked)
        self.assertEqual(_change(ranked, no_support), "changed")
        self.assertEqual(_change(ranked, tuple(ranked)), "stable")

    def test_same_empty_result_across_states(self):
        row = compare(QUERIES.loc[["footnotes"]], BASE, CANDIDATE).iloc[0]
        self.assertNotEqual(row.before_result, row.after_result)
        self.assertEqual(row.before_hits, row.after_hits)
        self.assertEqual(row.change, "empty")

    def test_bad_edges_are_not_silently_ignored(self):
        report = compare(QUERIES, BASE, CANDIDATE)
        for invalid in ["", None, 42, pd.NA, "glossary ", " tools"]:
            with self.subTest(value=invalid), self.assertRaisesRegex(ValueError, "endpoints"):
                affected(report, pd.DataFrame([["tools", invalid]], columns=EDGES.columns))

    def test_two_pins_and_runtime_validation(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            compare(QUERIES, BASE, replace(CANDIDATE, sha256=BASE.sha256))
        with self.assertRaisesRegex(ValueError, "state root"):
            compare(QUERIES, replace(BASE, state_root=CANDIDATE.state_root), CANDIDATE)
        truncated = BASE.data[:32]
        with self.assertRaises(InvalidKnowledgeImageError):
            replace(BASE, data=truncated, sha256=hashlib.sha256(truncated).hexdigest()).mount()

    def test_errors_do_not_become_zero_hits(self):
        for bad in [None, pd.NA, 42, "", "hello", "FROM * LIMIT 0"]:
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "row 1"):
                compare(pd.Series(["FROM *", bad]), BASE, CANDIDATE)
        with self.assertRaisesRegex(ValueError, "empty"):
            compare(QUERIES.iloc[:0], BASE, CANDIDATE)

    def test_cycles_shared_outputs_and_shortcuts(self):
        more = pd.DataFrame([("review", "summary"), ("summary", "review"),
                             ("citations", "review")], columns=EDGES.columns)
        report = compare(QUERIES, BASE, CANDIDATE)
        rows = affected(report, pd.concat([EDGES, more]))
        self.assertFalse(rows.duplicated(["row", "task"]).any())
        self.assertNotIn("appendix", rows.task.tolist())
        paths = rows[rows.task == "review"].set_index("source").path.to_dict()
        self.assertEqual(paths, {"citations": ("citations", "review"),
                                 "tools": ("tools", "review"),
                                 "glossary": ("glossary", "summary", "review")})


class TestAgent(unittest.TestCase):
    def run_cli(self, old, new, plan):
        return subprocess.run(
            [sys.executable, "-B", str(EXAMPLE / "review.py"), str(old), str(new), str(plan)],
            text=True, capture_output=True, timeout=30, cwd=EXAMPLE,
            env={**os.environ, "PYTHONPATH": str(EXAMPLE.parents[1] / "packages/core-python/src")},
        )

    def test_json_queue_preserves_missing_rows_without_returning_text(self):
        run = self.run_cli(OLD, NEW, EXAMPLE / "plan.json")
        self.assertEqual(run.returncode, 0, run.stderr)
        report = json.loads(run.stdout)
        self.assertEqual(report["uncovered_rows"], [0, 3])
        self.assertEqual(report["recheck"], ["glossary", "summary", "review", "citations", "tools"])
        self.assertEqual(len(report["causes"]), 8)
        self.assertEqual(len(report["checks"]), 4)
        self.assertNotIn("FROM ", run.stdout)
        self.assertNotIn("Beta supports alpha", run.stdout)

    def test_duplicate_task_names_keep_separate_causes(self):
        with tempfile.TemporaryDirectory() as folder:
            plan = Path(folder) / "review.json"
            checks = [{"task": "glossary", "eql": q} for q in QUERIES.iloc[:2]]
            plan.write_text(json.dumps(dict(PLAN, checks=checks)), encoding="utf-8")
            run = self.run_cli(OLD, NEW, plan)
            self.assertEqual(run.returncode, 0, run.stderr)
            payload = json.loads(run.stdout)
            self.assertEqual([c["task"] for c in payload["checks"]], ["glossary", "glossary"])
            self.assertEqual(payload["recheck"], ["glossary", "summary", "review"])
            self.assertEqual([c["row"] for c in payload["causes"]], [0, 0, 0, 1, 1, 1])

    def test_task_label_drift_is_an_error(self):
        with self.assertRaisesRegex(ValueError, "outer whitespace"):
            affected(compare(QUERIES.rename(index={"glossary": "glossary "}), BASE, CANDIDATE), EDGES)

    def test_wrong_file_order_produces_no_queue(self):
        run = self.run_cli(NEW, OLD, EXAMPLE / "plan.json")
        self.assertEqual(run.returncode, 2)
        self.assertIn("SHA-256", run.stderr)
        self.assertEqual(run.stdout, "")

    def test_duplicate_fields_cannot_hide_dependencies(self):
        original = json.dumps(PLAN)
        variants = [
            original[:-1] + ', "edges": []}',
            original.replace('"task":', '"task": "other", "task":', 1),
        ]
        with tempfile.TemporaryDirectory() as folder:
            plan = Path(folder) / "ambiguous.json"
            for variant in variants:
                with self.subTest(variant=variants.index(variant)):
                    plan.write_text(variant, encoding="utf-8")
                    run = self.run_cli(OLD, NEW, plan)
                    self.assertEqual(run.returncode, 2)
                    self.assertIn("Duplicate field", run.stderr)
                    self.assertEqual(run.stdout, "")

    def test_raw_images_and_empty_edges(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            data, plan = directory / "snapshot.knolo", directory / "criteria.json"
            data.write_bytes(BASE.data)
            plan.write_text(json.dumps(dict(PLAN, after=PLAN["before"], edges=[])), encoding="utf-8")
            run = self.run_cli(data, data, plan)
            self.assertEqual(run.returncode, 0, run.stderr)
            report = json.loads(run.stdout)
            self.assertEqual(report["recheck"], [])
            self.assertEqual(report["uncovered_rows"], [2, 3])


if __name__ == "__main__":
    unittest.main(verbosity=2)
