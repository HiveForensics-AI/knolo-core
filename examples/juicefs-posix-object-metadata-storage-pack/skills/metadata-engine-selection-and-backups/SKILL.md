---
name: metadata-engine-selection-and-backups
description: Choose the right JuiceFS metadata engine (Redis, TiKV, PostgreSQL) and automate metadata dumps separate from object storage.
---
# JuiceFS Metadata Engine Sizing & Scheduled Dumps

## Operational Guidance
- Match the metadata backend to inode scale and durability: Redis/Valkey with AOF + replicas for sub-millisecond <50M files, TiKV for >100M inodes with horizontal Raft scaling, or PostgreSQL when relational tooling is preferred.
- Schedule juicefs dump snapshots to a separate bucket/region and monitor juicefs_meta_ops_durations_histogram_seconds because losing the metadata engine renders the raw object-storage chunks unrecoverable.
