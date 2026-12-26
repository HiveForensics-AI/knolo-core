---
name: influxdb-shard-duration-and-retention
description: Optimize InfluxDB TSM compaction and disk reclamation by aligning shard group durations with retention policies and downsampling long-term buckets.
---
# Shard Group Durations & Downsampling Tiers

## Storage Lifecycle
- Align `shardGroupDuration` to retention policy length (e.g. `1h` for `< 2d` retention, `1d` for `2d–6m`, `7d` for `> 6m`) so each shard holds at least 100k+ points without creating thousands of tiny cold shards.
- Never delete old metrics with `DELETE` predicates (which write tombstones and fragment TSM files); separate hot raw data (7–30d retention) from downsampled rollup buckets (1m/1h/1d aggregates kept for 1–2 years) so retention drops entire shards cleanly.
- Keep point timestamps strictly ordered within batches; heavy out-of-order historical backfills into cold shards trigger expensive TSM re-compactions.
