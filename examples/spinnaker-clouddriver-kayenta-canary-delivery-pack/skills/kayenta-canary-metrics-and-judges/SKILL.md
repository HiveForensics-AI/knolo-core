---
name: kayenta-canary-metrics-and-judges
description: Gate production rollouts with baseline-vs-canary metric comparisons in Kayenta.
---
# Kayenta Automated Canary Analysis & Mann-Whitney Scoring

## Operational Guidance
- Deploy identical fresh baseline and canary ReplicaSets side-by-side so Kayenta compares warm-up behavior fairly rather than contrasting a cold canary against a week-old production pod.
- Weight critical error-rate and p99 latency metrics as fail-fast conditions in canary configs and validate metric queries before enforcing automated rollback.
