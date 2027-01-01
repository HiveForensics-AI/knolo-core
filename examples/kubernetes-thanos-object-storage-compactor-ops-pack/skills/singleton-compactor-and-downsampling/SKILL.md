---
name: singleton-compactor-and-downsampling
description: Compact and downsample multi-year Prometheus TSDB blocks without corrupting object storage.
---
# Singleton Thanos Compactor, Retention & Block Integrity

## Operational Guidance
- Always run strictly ONE Thanos Compactor replica per object-storage bucket with generous local NVMe scratch disk, explicit retention-resolution-raw/5m/1h policies, and --consistency-delay=30m.
- Monitor thanos_compact_group_compactions_failures_total and thanos_compactor_halted immediately, since a halted Compactor lets raw 2h blocks accumulate indefinitely.
