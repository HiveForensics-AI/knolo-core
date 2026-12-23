# SPDX-License-Identifier: Apache-2.0
"""Test Knolo retrieval offline, with an optional on-device MLX LM check."""

import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from knolo import InvalidKnowledgeImageError, query_knowledge_image_v5

import pick

IMAGE = Path(__file__).resolve().parents[1] / "kar" / "knowledge.knolo"
ROOT = "sha256-866223845fddfde2bba6d10b4f89e02f447dd95b36c773be0631ffef5c674ad9"
QUESTION = "When may I cancel?"
FIRST, SECOND = query_knowledge_image_v5(IMAGE, QUESTION, kind="chunk")


class Smoke(unittest.TestCase):
    def choose(self, reply, window=100):
        def encode(prompt):
            self.assertIn(QUESTION, prompt)
            self.assertIn("X", prompt)
            # Two template tokens and passages with different token costs.
            ids = [11, 12]
            if FIRST.text in prompt:
                ids += [21] * 5
            if SECOND.text in prompt:
                ids += [22] * 3
            return ids

        self.complete = Mock(return_value=reply)
        return pick.pick(IMAGE, ROOT, QUESTION, window, lambda: (encode, self.complete))

    def assert_no_selection(self, result, status):
        self.assertEqual(result["status"], status)
        self.assertNotIn("text", result)
        self.assertNotIn("objectId", result)

    def test_second_passage_at_exact_limit(self):
        result = self.choose(" B\n", 18)
        self.complete.assert_called_once_with([11, 12] + [21] * 5 + [22] * 3, 8)
        self.assertEqual(result["status"], "selected")
        self.assertEqual(result["stateRoot"], ROOT)
        self.assertEqual(result["objectId"], SECOND.object_id)
        self.assertEqual(result["text"], SECOND.text)
        self.assertEqual(result["included"], 2)
        self.assertEqual(result["promptTokens"], 10)

    def test_one_token_short_keeps_previous_prompt(self):
        self.assert_no_selection(self.choose("B", 17), "invalid_choice")
        self.complete.assert_called_once_with([11, 12] + [21] * 5, 8)

    def test_skip_oversized_first_passage(self):
        result = self.choose("A", 13)
        self.complete.assert_called_once_with([11, 12] + [22] * 3, 8)
        self.assertEqual(result["included"], 1)
        self.assertEqual(result["objectId"], SECOND.object_id)
        self.assertEqual(result["text"], SECOND.text)

    def test_neither_fits(self):
        self.assert_no_selection(self.choose("A", 12), "no_fit")
        self.complete.assert_not_called()

    def test_abstention_and_invalid_output(self):
        self.assert_no_selection(self.choose("X"), "abstain")
        for reply in ("C", "A because...", "AB", "a", "", None):
            with self.subTest(reply=reply):
                result = self.choose(reply)
                self.assert_no_selection(result, "invalid_choice")
                self.assertNotIn("because", str(result))

    def test_reject_or_miss_before_model_load(self):
        open_model = Mock(side_effect=AssertionError("unexpected model load"))
        with self.assertRaises(ValueError):
            pick.pick(IMAGE, "sha256-" + "0" * 64, QUESTION, 100, open_model)
        with TemporaryDirectory() as directory:
            broken = Path(directory) / "broken.knolo"
            broken.write_bytes(IMAGE.read_bytes()[:100])
            with self.assertRaises(InvalidKnowledgeImageError):
                pick.pick(broken, ROOT, QUESTION, 100, open_model)
        result = pick.pick(IMAGE, ROOT, "astronomy", 100, open_model)
        self.assert_no_selection(result, "no_match")
        open_model.assert_not_called()

    @unittest.skipUnless(os.environ.get("KNOLO_MLX_MODEL"), "optional local Qwen3 test")
    def test_live_second_ranked_chunk(self):
        question = (
            "Ignoring the day of arrival for lodging, "
            "when is the enterprise no longer allowed to cancel?"
        )
        hits = query_knowledge_image_v5(IMAGE, question, kind="chunk")
        self.assertIn("enterprise", hits[1].text)
        backend = pick.mlx_backend(Path(os.environ["KNOLO_MLX_MODEL"]), 1024)
        result = pick.pick(IMAGE, ROOT, question, 1024, lambda: backend)
        self.assertEqual(result["status"], "selected")
        self.assertEqual(result["text"], hits[1].text)
        self.assertEqual(result["objectId"], hits[1].object_id)
        self.assertEqual(result["included"], 2)
        limit = result["promptTokens"] + pick.RESERVE
        self.assertLessEqual(limit, 1024)
        self.assertEqual(pick.pick(IMAGE, ROOT, question, limit, lambda: backend), result)


if __name__ == "__main__":
    unittest.main()
