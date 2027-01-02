---
name: vector-disk-buffers-and-e2e-acks
description: Guarantee zero log loss during downstream outages in Vector using bounded disk buffers, acknowledgements.enabled=true, and explicit when_full strategies.
---
# Durability, Disk Buffers & Backpressure

## Delivery Guarantees
- Configure `buffer = { type = "disk", max_size = 10737418240, when_full = "block" }` (on critical audit/billing streams) or `when_full = "drop_newest"` (on non-critical debug streams where blocking app stdout would stall containers) on every production sink.
- Enable `acknowledgements.enabled = true` on sources and sinks that support end-to-end acks (Kafka, HTTP, File) so checkpoints advance only after the downstream sink confirms persistence.
- Size sink `batch.max_bytes` / `batch.timeout_secs` and `request.concurrency = "adaptive"` (AIMD) so Vector automatically backs off when Elasticsearch/ClickHouse/S3 returns 429/503.
