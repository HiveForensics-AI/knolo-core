---
name: runconfig-timeouts-and-ci-artifact-diffs
description: Configure Ragas RunConfig max_workers/timeouts cleanly and archive per-row evaluation CSVs in CI.
---
# RunConfig Rate-Limit Safety & Per-Row CI Regression Diffs

## Operational Guidance
- Tune RunConfig(max_workers=..., timeout=..., max_retries=...) to match provider TPM/RPM limits so batch evaluations complete without partial NaN metric rows.
- Export EvaluationResult to_pandas() artifacts in CI and diff worst-performing rows between baseline and candidate retrieval branches.
