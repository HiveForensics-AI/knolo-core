---
name: rocksdb-incremental-checkpoints-and-state-ttl
description: Prevent unbounded state growth and checkpoint timeouts in streaming jobs.
---
# RocksDB Incremental Checkpointing & Bounded State TTL

## Operational Guidance
- Enable RocksDB incremental checkpointing to S3/GCS with explicit StateTtlConfig on keyed window/join state so state size stays predictable across months of uptime.
- Assign explicit uid() strings to every Flink operator so stateful upgrades from Savepoints never fail due to auto-generated hash drift.
