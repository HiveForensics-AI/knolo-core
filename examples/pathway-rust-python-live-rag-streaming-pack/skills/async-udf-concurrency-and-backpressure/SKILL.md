---
name: async-udf-concurrency-and-backpressure
description: Bound Pathway async UDF concurrency, retry backoff, and worker thread counts to respect downstream rate limits.
---
# Bounded Async UDF Concurrency & Downstream Rate-Limit Safety

## Operational Guidance
- Set explicit capacity, timeout, and exponential retry policies on Pathway AsyncTransformer / pw.udf wrappers calling OpenAI/Cohere/internal APIs so document burst ingests do not trigger HTTP 429 storms.
- Monitor Pathway Prometheus telemetry (operator latency, memory RSS, connector lag) and size PATHWAY_THREADS to container CPU limits for predictable throughput.
