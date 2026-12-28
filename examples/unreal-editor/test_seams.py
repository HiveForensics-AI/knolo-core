"""Local end-to-end checks. Only the editor boundary is absent."""

import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from unreal_seams import check_bounds

HERE = Path(__file__).resolve().parent


def run_seam(delta_cm, stage="finish", axis="x", reverse=False):
    left = [(0, 100), (0, 100), (0, 100)]
    right = left.copy()
    right["xyz".index(axis)] = (100 + delta_cm, 200 + delta_cm)
    return check_bounds([right, left] if reverse else [left, right], stage, axis)


class Seams(unittest.TestCase):
    def test_same_measurement_different_rule(self):
        rough = run_seam(0.3, "blockout")
        final = run_seam(0.3)
        self.assertAlmostEqual(rough["seamMm"], 3)
        self.assertAlmostEqual(final["seamMm"], 3)
        self.assertEqual((rough["status"], final["status"]), ("PASS", "HOLD"))
        a, b = rough["citation"], final["citation"]
        self.assertEqual(a["stateRoot"], b["stateRoot"])
        self.assertNotEqual(a["objectId"], b["objectId"])
        self.assertEqual(b["integrity"], "record-and-replay")

    def test_inclusive_limits_and_overlap(self):
        for cm, expected in [
            (0.1, "PASS"),
            (-0.05, "PASS"),
            (0.10001, "HOLD"),
            (-0.05001, "HOLD"),
        ]:
            with self.subTest(cm=cm):
                result = run_seam(cm, axis="y", reverse=True)
                self.assertAlmostEqual(result["seamMm"], 10 * cm)
                self.assertEqual(result["status"], expected)
        self.assertEqual(run_seam(0, axis="z")["status"], "PASS")

    def test_unknown_rule_and_wrong_label(self):
        for stage in ("unlisted", "gapmm", "--pins"):
            with self.subTest(stage=stage):
                self.assertEqual(run_seam(0, stage)["status"], "NEED_CONTEXT")

    def test_refuse_edge_only_contact_and_invalid_selection_before_lookup(self):
        a = [(0, 100)] * 3
        for boxes in (
            None,
            [],
            [a],
            [a, a, a],
            [a, [(100, 200)] * 3],
            [a, [None] * 3],
            [a, [(1, "two")] * 3],
            [a, [(1, 3), (0, 0), (1, 2)]],
            [a, [(1, float("nan"))] * 3],
        ):
            with self.subTest(boxes=boxes), patch("unreal_seams._lookup") as lookup:
                self.assertEqual(
                    check_bounds(boxes, "finish")["status"], "NEED_CONTEXT"
                )
                lookup.assert_not_called()

    def test_failed_helper_is_not_a_pass(self):
        with patch("unreal_seams._lookup", side_effect=FileNotFoundError):
            self.assertEqual(run_seam(0)["status"], "NEED_CONTEXT")

    def test_incomplete_or_unverified_evidence(self):
        for integrity in ("record-only", None):
            result = {
                "rule": {"stage": "finish", "gapMm": 1, "overlapMm": 0.5},
                "citation": {"integrity": integrity},
            }
            with patch("unreal_seams._lookup", return_value=result):
                self.assertEqual(run_seam(0)["status"], "NEED_CONTEXT")

    def test_export_can_be_replayed_by_existing_example(self):
        with tempfile.TemporaryDirectory() as root:
            output = Path(root) / "seam evidence"
            result = json.loads(
                subprocess.check_output(
                    ["node", HERE / "rule.mjs", "finish", output], timeout=15
                )
            )
            verify = [
                "node",
                HERE.parent / "receipt-bundle" / "verify.mjs",
                output / "receipt.json",
                output / "seams.v5",
            ]
            replay = json.loads(subprocess.check_output(verify, timeout=15))
            self.assertEqual(replay["receiptId"], result["citation"]["receiptId"])
            self.assertEqual(replay["integrity"], "record-and-replay")
            self.assertEqual(replay["decision"], "allow")
            bundle = json.loads((output / "receipt.json").read_bytes())
            bundle["receipt"]["query"] = "blockout"
            (output / "receipt.json").write_text(json.dumps(bundle), encoding="utf-8")
            changed = subprocess.run(verify, capture_output=True, timeout=15)
            self.assertNotEqual(changed.returncode, 0)


if __name__ == "__main__":
    unittest.main()
