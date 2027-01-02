# Preventing TiKV Region Write Hotspots With AUTO_RANDOM

## Enforcing AutoRandomHotspotGuard
TiKV stores rows ordered by clustered primary key in 96 MB Raft Regions. Monotonically increasing `AUTO_INCREMENT` primary keys funnel every insert into the last Region leader on a single TiKV node.
- Replace `AUTO_INCREMENT` with `BIGINT PRIMARY KEY AUTO_RANDOM` (`AutoRandomHotspotGuard`) on high-ingest tables, and add `SHARD_ROW_ID_BITS = 4` + `PRE_SPLIT_REGIONS = 4` on tables with non-clustered or non-integer primary keys.
- Inspect TiDB Dashboard's Key Visualizer and `INFORMATION_SCHEMA.TIKV_REGION_STATUS` to spot bright horizontal hotspot bands caused by sequential timestamps or small lookup tables.
- Enable `tidb_enable_clustered_index = ON` (default in modern TiDB) so point lookups on composite primary keys avoid double-lookup round trips to TiKV.\n