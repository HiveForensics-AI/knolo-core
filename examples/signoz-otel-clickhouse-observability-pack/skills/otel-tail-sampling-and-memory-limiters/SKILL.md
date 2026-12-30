---
name: otel-tail-sampling-and-memory-limiters
description: Deploy load-balanced SigNoz OTel Collectors with memory_limiter and latency/error tail sampling.
---
# SigNoz OTel Tail-Based Sampling & Collector Backpressure

## Operational Guidance
- Place memory_limiter first in every SigNoz OTel Collector processor chain followed by batch so traffic spikes shed load gracefully instead of OOM-killing collector pods.
- Use a two-tier collector architecture with loadbalancingexporter routing by traceID into tail-sampling collectors so 100% of error spans and slow p99 traces are kept while routine 200 OK traces sample at 5-10%.
