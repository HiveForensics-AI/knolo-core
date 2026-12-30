---
name: continuous-steady-state-probes
description: Attach LitmusChaos HTTP, PromQL, and k8sProbe steady-state checks to every ChaosEngine before injecting faults.
---
# Steady-State HTTP & PromQL Resilience Probes

## Operational Guidance
- Require at least one Continuous httpProbe or promProbe (verifying p99 latency and 5xx error budget) on every LitmusChaos ChaosEngine so an experiment fails cleanly if user-facing SLOs degrade during fault injection.
- Run SOT (Start of Test) and EOT (End of Test) k8sProbe assertions verifying PodDisruptionBudgets and replica readiness recover within the bounded probeTimeout and retry window.
