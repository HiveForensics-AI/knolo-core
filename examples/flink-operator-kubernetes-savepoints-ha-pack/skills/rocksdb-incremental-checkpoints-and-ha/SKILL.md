---
name: rocksdb-incremental-checkpoints-and-ha
description: Enable Kubernetes HA metadata, RocksDB incremental S3 checkpoints, and aligned/unaligned checkpoint tuning.
---
# Kubernetes HA Metadata & RocksDB Incremental Checkpoints

## Operational Guidance
- Configure high-availability.type=kubernetes backed by durable S3/GCS high-availability.storageDir alongside state.backend.type=rocksdb and state.backend.incremental=true so JobManager failovers recover automatically without ZooKeeper.
- Mount local NVMe volumes for RocksDB state.backend.rocksdb.localdir and alert when checkpoint duration approaches checkpointing.interval or failed checkpoint counts increase.
