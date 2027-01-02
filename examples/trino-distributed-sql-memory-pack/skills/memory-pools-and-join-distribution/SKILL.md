# Trino Memory Pools & BroadcastJoinCeiling Safety

## Preventing Worker OOMs on Large Hash Joins
- Configure `query.max-memory-per-node` to roughly 30–50% of JVM `-Xmx` (leaving 20–30% OS page cache outside the JVM container limit) and cap `join-max-broadcast-table-size` (`BroadcastJoinCeiling`, e.g. `100MB`) so missing/stale table stats never broadcast a 20 GB table to every worker.
- Run `ANALYZE table_name` (or maintain Iceberg/Delta metadata stats) so Trino's cost-based optimizer places the smaller relation on the build (right) side of hash joins and automatically selects `AUTOMATIC` join distribution safely.
- Enable `enable-dynamic-filtering=true` so probe-side Parquet/ORC scans prune row groups and files using runtime min/max values collected from the build side.\n