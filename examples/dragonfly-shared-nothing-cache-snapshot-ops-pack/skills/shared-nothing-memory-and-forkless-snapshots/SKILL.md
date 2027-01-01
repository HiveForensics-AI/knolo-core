---
name: shared-nothing-memory-and-forkless-snapshots
description: Achieve multi-core cache throughput without Linux fork memory doubling.
---
# Shared-Nothing Thread Pinning & Forkless Snapshotting

## Operational Guidance
- Pin Dragonfly --proactor_threads to dedicated CPU cores with --maxmemory sized to ~80% of container memory limit, leveraging its forkless snapshot engine to save S3/disk dumps with minimal extra RAM.
- Enable --cache_mode=true for pure cache workloads so Dragonfly automatically evicts low-utility items before reaching hard OOM.
