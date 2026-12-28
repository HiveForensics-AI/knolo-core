"""Exercise the DSPy Module using only the committed V5 demo."""

import json
import unittest
from pathlib import Path

import dspy
from knolo_retriever import KnoloRetriever

DEMO = Path(__file__).resolve().parents[1] / "glama"
PINS = json.loads((DEMO / "pins.json").read_text(encoding="utf-8"))


def retriever(digest=PINS["sha256"], root=PINS["stateRoot"], k=3):
    return KnoloRetriever(DEMO / "demo.v5", digest=digest, state_root=root, k=k)


class RetrieverTests(unittest.TestCase):
    def test_offline_prediction(self):
        result = retriever()("refunds")
        self.assertIsInstance(result, dspy.Prediction)
        self.assertEqual(result.state_root, PINS["stateRoot"])
        self.assertEqual(len(result.object_ids), 1)
        self.assertIn("30 days", result.passages[0])

    def test_multi_query_deduplicates_and_reranks(self):
        search = retriever()
        queries = ["receipt", "annual", "refunds", " receipt "]
        result = search(queries)
        self.assertEqual(len(set(result.object_ids)), 2)
        self.assertEqual(result.object_ids, search(["annual", "refunds", "receipt"]).object_ids)
        self.assertIn("30 days", result.passages[0])
        self.assertIn("receipt", result.passages[1])
        self.assertEqual(retriever(k=1)(queries).object_ids, result.object_ids[:1])

    def test_empty_result_and_stable_ties(self):
        search = retriever()
        self.assertEqual(search("aardvark").passages, [])
        result = search(["refunds", "receipt"])
        self.assertEqual(result.object_ids, sorted(result.object_ids))

    def test_rejects_bad_pins_and_bounds(self):
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            retriever(digest="0" * 64)
        with self.assertRaisesRegex(ValueError, "root mismatch"):
            retriever(root="sha256-" + "0" * 64)
        for k in [0, -1, True]:
            with self.assertRaises(ValueError):
                retriever(k=k)

    def test_rejects_invalid_queries(self):
        search = retriever()
        for query in [[], "", ["refunds", None], "  from objects"]:
            with self.assertRaises(ValueError):
                search(query)


if __name__ == "__main__":
    unittest.main()
