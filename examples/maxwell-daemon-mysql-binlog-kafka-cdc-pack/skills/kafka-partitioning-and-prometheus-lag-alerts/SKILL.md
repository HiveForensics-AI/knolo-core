---
name: kafka-partitioning-and-prometheus-lag-alerts
description: Partition Kafka CDC messages by primary key for per-row ordering and alert on Maxwell replication lag.
---
# Primary-Key Partition Ordering & Lag Observability

## Operational Guidance
- Set producer_partition_by=primary_key (or table) with Kafka acks=all and compression.type=lz4/zstd so updates and deletes for the same entity stay strictly ordered within a partition.
- Expose Maxwell's Prometheus JMX/HTTP metrics (maxwell_replication_lag, maxwell_messages_failed) and alert whenever binlog lag climbs or heartbeats stop advancing.
