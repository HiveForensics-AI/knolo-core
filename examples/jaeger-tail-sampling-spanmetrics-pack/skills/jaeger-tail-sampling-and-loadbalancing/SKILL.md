---
name: jaeger-tail-sampling-and-loadbalancing
description: Retain 100% of error and high-latency traces in Jaeger while cutting storage 90% using two-tier OTel Collectors with traceID load balancing.
---
# Jaeger Tail-Based Sampling Architecture

## Sampling Topology
- Deploy a two-tier OpenTelemetry Collector pipeline in front of `jaeger`: tier-1 gateways route spans using the `loadbalancing` exporter (`routing_key: traceID`) so every span of a trace lands on the exact same tier-2 tail-sampling collector.
- Configure `tail_sampling` policies to keep 100% of `status_code: ERROR` spans, 100% of traces exceeding P99 latency thresholds, and a bounded `probabilistic` baseline (e.g. `1–5%`) for healthy traffic.
- Set `decision_wait` (e.g. `10–30s`) above your longest synchronous request timeout and cap `num_traces` to bound collector RAM.
