---
name: logstash-jvm-sizing-and-monitoring
description: Keep Logstash nodes stable under peak load by pinning equal Xms/Xmx heap, setting realistic batch sizes, and alerting on queue congestion.
---
# JVM Sizing & Runtime Observability

## Operations
- Pin equal `-Xms` and `-Xmx` in `jvm.options` (typically 2–8 GB, never >50% of container RAM and never >31 GB) to avoid heap resizing pauses and container OOMKills.
- Tune `pipeline.batch.size` (`125–1000`) and `pipeline.batch.delay` (`50ms`) to match bulk output targets without exceeding Elasticsearch/OpenSearch HTTP bulk limits (`5–15 MB`).
- Monitor Logstash `_node/stats/pipelines` for `events.duration_in_millis`, `reloads.failures`, and `queue.queue_size_in_bytes`.
