---
name: raft-sharding-and-snapshot-recovery
description: Scale collections horizontally with deterministic backup and restore.
---
# Distributed Shard Placement & Incremental Snapshots

## Operational Guidance
- Size collection shard_number to cluster node count with replication_factor >= 2 and write_consistency_factor=2 for durable high availability.
- Automate Qdrant collection snapshot exports to S3 and verify checksums before pruning old snapshots.
