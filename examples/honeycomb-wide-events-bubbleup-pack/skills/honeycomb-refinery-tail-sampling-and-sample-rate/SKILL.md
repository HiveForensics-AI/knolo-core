---
name: honeycomb-refinery-tail-sampling-and-sample-rate
description: Cut Honeycomb event volume 80%+ without losing outliers by deploying Refinery tail-based sampling with accurate SampleRate weighting.
---
# Refinery Tail-Based Sampling

## Sampling Architecture
- Deploy **Honeycomb Refinery** in front of high-QPS services using `RulesBasedSampler` + `EMADynamicSampler`: retain `100%` of traces with `error=true`, HTTP `5xx`, or `duration_ms > slo_threshold`, while dynamically downsampling repetitive healthy `200 OK` traffic by `(service, route, status_code)`.
- Always propagate the exact `SampleRate` integer so Honeycomb automatically weights `COUNT`, `SUM`, and SLO error budgets accurately.
- Run Refinery behind a trace-ID-aware peer cluster (Redis peer discovery) and monitor `refinery_incoming_router_dropped` + `memory_heap_alloc` so trace buffers never evict early.
