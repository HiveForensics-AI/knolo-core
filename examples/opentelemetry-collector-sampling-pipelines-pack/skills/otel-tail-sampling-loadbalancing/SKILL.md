---
name: otel-tail-sampling-loadbalancing
description: Two-tier loadbalancingexporter routing by traceID into TailSamplingGateway collectors for accurate error/latency sampling.
---

# OTel TailSamplingGateway, Trace-ID Routing & Policy Tuning

## Consistent Trace-ID Affinity
- Deploy tail sampling as a two-tier topology: stateless edge collectors use loadbalancingexporter (routing_key: traceID) to send every span of a given trace to the same TailSamplingGateway replica.
- Tune decision_wait longer than p99 end-to-end trace duration and cap num_traces to match gateway heap; pair 100% error and slow-latency policies with a probabilistic baseline (e.g., 1%-5%) for normal traffic.
