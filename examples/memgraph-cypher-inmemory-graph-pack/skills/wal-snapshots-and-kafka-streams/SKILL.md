---
name: wal-snapshots-and-kafka-streams
description: Configure Memgraph snapshot intervals, WAL retention, and backpressure-safe Kafka/Redpanda stream consumers.
---
# Snapshot/WAL Durability & Streaming Graph Ingestion

## Operational Guidance
- Tune --storage-snapshot-interval-sec and --storage-snapshot-retention-count alongside --storage-wal-enabled=true so crash recovery replays minutes of WAL instead of hours after a node restart.
- Keep Memgraph Kafka/Redpanda stream transformation modules lightweight and idempotent (using MERGE on indexed keys) and alert on consumer offset lag when graph write transactions stall.
