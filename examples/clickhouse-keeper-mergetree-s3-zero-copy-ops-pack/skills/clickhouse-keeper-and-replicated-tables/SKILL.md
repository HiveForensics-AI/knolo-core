---
name: clickhouse-keeper-and-replicated-tables
description: Replace JVM ZooKeeper with lightweight C++ ClickHouse Keeper for replication metadata.
---
# ClickHouse Keeper 3-Node Raft & ReplicatedMergeTree HA

## Operational Guidance
- Deploy 3 standalone ClickHouse Keeper nodes on low-latency SSDs with separate log_storage_path and snapshot_storage_path and monitor ZooKeeper latency and outstanding requests.
- Use ReplicatedMergeTree (or ReplicatedReplacingMergeTree with FINAL/argMax) across 2+ replicas per shard so rolling upgrades and disk failures remain non-disruptive.
