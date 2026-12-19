---
name: benchmark-compare
description: Review whether a reported benchmark gain is supported by a paired evaluation.
---

# Compare benchmark results on the same held-out examples

Before comparing scores, ask for the benchmark revision, split identifier, ordered evaluation IDs, metric formula and evaluator version. Also ask which material was visible during training or tuning. Compare those fields across runs and retain their source evidence. A dataset name alone leaves the comparison unresolved.

If either run drops, adds or duplicates examples, withhold the reported gain. Identify the differing IDs and request both runs on the same frozen split. A score can describe the examples actually scored, while the difference across samples does not establish improvement. Avoid silently forcing a match by keeping only the intersection.

On a matched split, align predictions by stable example ID and calculate the metric from the recorded labels and predictions. Report denominators and the paired outcomes: both correct, candidate only correct, baseline only correct, and both wrong. An observed difference describes the evaluated split. Claims about future performance require evidence beyond the paired counts.

Cite the procedure and the evaluation evidence separately. A verified Knolo receipt identifies the pack and retrieved guidance. The evaluation records support the score and comparison.
