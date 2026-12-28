---
name: kafka-supervisor-and-late-data
description: Bound Druid Kafka ingestion lag, segment handoff timeouts, and late-arriving event rejections.
---
# Kafka Indexing Service Supervisors, Task Duration & Late-Message Bounds

## Streaming Ingestion Hygiene
- Set `lateMessageRejectionPeriod` on Kafka supervisors so backfilled historical events do not reopen months-old intervals and create hundreds of tiny uncompacted segments.
- Size `taskCount` as a clean divisor of Kafka partitions and ensure `replicas >= 2` for HA real-time querying without handoff gaps.
