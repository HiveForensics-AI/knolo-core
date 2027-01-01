"""Independent byte-set oracle for small intervals. No Spark install needed."""
import random
import runpy
import unittest
from pathlib import Path

compare = runpy.run_path(
    str(Path(__file__).parent / "skills" / "knolo-delta" / "delta.py")
)["compare"]


def byte_set(spans):
    return {(key, i) for key, start, end in spans for i in range(start, end)}


class TestDelta(unittest.TestCase):
    def test_overlap(self):
        rng = random.Random(42)

        def sample():
            return [[rng.randrange(3), *sorted(rng.choices(range(12), k=2))]
                    for _ in range(rng.randrange(16))]

        for _ in range(256):
            old, new = sample(), sample()
            a, b = byte_set(old), byte_set(new)
            result = compare({"before": old * 2, "after": new})
            self.assertEqual(result, {"kept": len(a & b), "removed": len(a - b), "added": len(b - a)})
            for span in old:
                if span[1] < span[2]:
                    guarded = compare({"before": old * 2, "after": new, "required": span})
                    self.assertEqual(guarded["missingRequired"], len(byte_set([span]) - b))
                    break

    def test_passage_across_adjacent_spans(self):
        baseline = [[2, 9, 14], [2, 4, 9]]
        result = compare({
            "before": baseline, "required": [2, 5, 13],
            "after": [[2, 0, 7], [2, 5, 7], [2, 11, 18], [1, 7, 11]],
        })
        self.assertEqual(result["missingRequired"], 4)

    def test_reject_unusable_baseline(self):
        for span in [[0, 1, 1], [1, 0, 2], [0, 0, 4], [0, 0, True]]:
            with self.assertRaises(ValueError):
                compare({"before": [[0, 0, 3]], "after": [], "required": span})

    def test_invalid_span(self):
        for span in [[0, 3, 1], [1, -1, 0], [1, 0, True]]:
            with self.assertRaises(ValueError):
                compare({"before": [], "after": [span]})


if __name__ == "__main__":
    unittest.main()
