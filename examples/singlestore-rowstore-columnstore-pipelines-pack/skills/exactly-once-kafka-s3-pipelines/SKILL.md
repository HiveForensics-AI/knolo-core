---
name: exactly-once-kafka-s3-pipelines
description: Operate high-throughput SingleStore pipelines with partition parallelism, error tables, and idempotent upserts.
---
# Exactly-Once Kafka/S3 Pipelines, Batch Sizing & Stored Proc Transforms

## Reliable Streaming Ingestion
- Match Kafka topic partition count to a multiple of leaf database partitions and tune `MAX_PARTITIONS_PER_BATCH` + `BATCH_INTERVAL` so micro-batches stay large enough to avoid columnstore small-segment fragmentation.
- Use `INTO PROCEDURE` with `ON DUPLICATE KEY UPDATE` for idempotent CDC merges and inspect `information_schema.PIPELINES_ERRORS` continuously.
