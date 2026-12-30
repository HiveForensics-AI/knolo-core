---
name: kpa-concurrency-and-panic-window
description: Tune Knative Pod Autoscaler containerConcurrency, target-utilization-percentage, and panic-window thresholds to stop thrashing.
---
# Knative KPA Concurrency Targets & Panic-Mode Stabilization

## Operational Guidance
- Set `spec.template.spec.containerConcurrency` to the verified per-pod saturation limit rather than leaving it unbounded (`0`), and pair it with `autoscaling.knative.dev/target-utilization-percentage: "70"` so KPA scales up before tail latency spikes.
- Separate `stable-window` (`60s`) from `panic-window-percentage` (`10`) and `panic-threshold-percentage` (`200`) so brief 6-second bursts double capacity quickly without triggering rapid scale-down oscillations during `scale-down-delay`.
