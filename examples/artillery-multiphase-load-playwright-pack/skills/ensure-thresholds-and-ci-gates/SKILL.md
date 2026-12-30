---
name: ensure-thresholds-and-ci-gates
description: Enforce automated p95/p99 latency and error-rate gates using Artillery config.ensure in CI pipelines.
---
# Automated CI Regression Gates via Artillery Ensure Thresholds

## Operational Guidance
- Declare explicit config.ensure assertions (for example maxErrorRate: 0.5, http.response_time.p95 < 250, http.response_time.p99 < 600) so Artillery exits non-zero automatically on release latency regressions.
- Export JSON reports (--output report.json) and track apdex/p99 trends per commit in CI artifacts rather than eyeballing terminal summaries.
