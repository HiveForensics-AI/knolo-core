---
name: clickhouse-kafka-storage-sizing
description: Size PostHog ClickHouse NVMe volumes, Kafka retention, and PostgreSQL metadata separately for steady ingestion.
---
# ClickHouse/Kafka/Postgres Separation & Ingestion Headroom

## Operational Guidance
- Allocate fast dedicated NVMe volumes with explicit TTL retention policies for PostHog ClickHouse events and session_replay_events tables while keeping Kafka topic retention bounded (24-48h) so consumer lag never fills broker disks.
- Monitor ClickHouse active parts, Kafka consumer group lag, and PostHog plugin-server memory usage continuously so sudden client event loops or runaway autocapture bursts surface immediately.
