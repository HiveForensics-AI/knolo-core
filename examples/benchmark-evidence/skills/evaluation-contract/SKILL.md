---
name: evaluation-contract
description: Freeze the benchmark contract before comparing runs.
---

# Freeze the evaluation contract

Write down the data revision, held-out split identifier, metric definition and evaluator version before scoring. For binary exact match, the numerator is the number of item labels matched by predictions and the denominator is the number of scored items. Record both counts. Preserve the label version so later reviewers can distinguish a metric change from a data correction.

Give each scored item a stable ID. Store the set of IDs, any eligibility filter and the reason for any omitted item. Match outputs by ID even if the evaluator returned them in a different order. If two versions disagree on a label for an otherwise matched ID, stop and resolve which label revision applies.

Retain which examples were available to the builder before judging. Use separate development and held-out data, and record when work started using held-out feedback. A matching contract establishes comparability on the recorded rows. It leaves independence from training and tuning as a separate check.
