---
name: producer-batching-and-connector-checkpoints
description: Tune Fluvio producer batching/compression and monitor connector offset lag and delivery semantics.
---
# Producer Batching, Compression & Connector Offset Hygiene

## Operational Guidance
- Configure Fluvio producer linger_ms, batch_size, and compression (gzip/snappy/lz4) for high-throughput telemetry streams while reserving zero-linger low-latency settings for interactive control topics.
- Run Fluvio CDK inbound/outbound connectors with explicit consumer group offset storage and dead-letter error handling so transient sink outages resume cleanly without silent event loss.
