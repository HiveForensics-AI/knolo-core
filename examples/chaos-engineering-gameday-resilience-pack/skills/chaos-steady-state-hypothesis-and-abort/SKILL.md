---
name: chaos-steady-state-hypothesis-and-abort
description: Run safe fault-injection experiments by defining measurable steady-state SLOs, minimal blast radius, and automated stop triggers.
---
# Steady-State Hypotheses & Automated Abort Guardrails

## Experiment Safety Rules
- Before injecting any fault in a `gameday` or automated chaos run, write down a quantitative steady-state hypothesis (e.g., checkout error rate < 0.2% and P99 latency < 400ms).
- Bound blast radius to the smallest unit that proves the hypothesis (a single canary pod, 1% synthetic header traffic, or one non-leader AZ) before scaling up.
- Wire automated abort monitors (Prometheus/Datadog alert hooks + one-click kill switch) that immediately revert network/CPU/pod faults if customer-facing error budgets spike.
