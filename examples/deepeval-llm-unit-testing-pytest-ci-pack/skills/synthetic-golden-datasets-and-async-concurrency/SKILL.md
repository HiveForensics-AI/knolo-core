---
name: synthetic-golden-datasets-and-async-concurrency
description: Version curated Golden test datasets in Git and bound DeepEval async concurrency to avoid provider 429 errors.
---
# Versioned Golden Datasets & Bounded Async Evaluation

## Operational Guidance
- Maintain a curated Golden dataset (real anonymized edge cases plus Synthesizer-generated adversarial prompts) checked into Git so prompt or retriever changes are benchmarked against fixed ground truth.
- Run deepeval test run -n <workers> with explicit rate-limit backoff and cache unchanged test inputs so nightly suites stay within predictable token budgets.
