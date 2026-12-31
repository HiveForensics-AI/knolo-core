---
name: incremental-checkpoints-and-compaction-ttl
description: Use Kvrocks RocksDB checkpoints for fast backups and understand lazy TTL reclamation via compaction.
---
# RocksDB Checkpoint Backups & TTL Compaction Reclamation

## Operational Guidance
- Take consistent backups via RocksDB checkpoints or kvrocks2redis/S3 snapshot scripts rather than copying live SST files directly, and test point-in-time restores into staging.
- Remember that expired keys in Kvrocks reclaim disk space during RocksDB compaction (COMPACT command or scheduled periodic compaction), so schedule off-peak compactions on heavy-TTL namespaces.
