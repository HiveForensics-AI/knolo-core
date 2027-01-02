---
name: thanos-mimir-compactor-and-downsampling
description: Keep multi-year object-storage metrics fast and corruption-free by running Thanos Compactor as a singleton and aligning raw/5m/1h retention tiers.
---
# Object-Storage Compaction & Downsampling

## Storage Lifecycle
- Never run two overlapping Thanos Compactor instances against the same S3/GCS bucket prefix (compactor is strictly a single-writer process per bucket/sharding key; use Mimir's distributed ring compactor for multi-replica scaling).
- Configure tiered retention intentionally (`--retention.resolution-raw=30d`, `--retention.resolution-5m=180d`, `--retention.resolution-1h=2y`) so 1-year Grafana dashboards query compact downsampled blocks in milliseconds.
- Alert on `thanos_compact_halted == 1` or overlapping block errors immediately—a halted compactor lets raw 2h blocks pile up and degrade query latency rapidly.
