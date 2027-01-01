---
name: auto-random-keys-and-pd-hotspot-mitigation
description: Eliminate single-region Raft leader bottlenecks on monotonic inserts.
---
# AUTO_RANDOM Keys & PD Write-Hotspot Mitigation

## Operational Guidance
- Replace AUTO_INCREMENT integer primary keys with BIGINT PRIMARY KEY AUTO_RANDOM and enable SHARD_ROW_ID_BITS for tables without clustered integer keys so writes scatter across TiKV regions.
- Inspect PD hot-read and hot-write metrics via pd-ctl hot write and tune hot-region-schedule-limit carefully without saturating RocksDB compaction bandwidth.
