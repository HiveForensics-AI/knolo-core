---
name: cicd-canary-automated-analysis
description: Comparing canary vs baseline pods on identical traffic slices with statistical error-rate and p99 latency abort gates.
---

# Automated Canary Traffic Steps, Baseline Comparison & Abort Criteria

## Objective Promotion Gates
- Compare the canary against a freshly deployed baseline replica (same cold-cache/JIT state) across staged traffic steps (1% -> 10% -> 50% -> 100%) using predefined SLO gates (5xx rate, p99 latency, saturation, business conversion).
- Require minimum request sample counts before promoting and automate immediate abort + traffic shift to 0% on threshold breach.
