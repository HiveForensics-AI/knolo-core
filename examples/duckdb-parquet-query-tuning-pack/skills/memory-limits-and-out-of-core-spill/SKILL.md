# DuckDB Memory Limits, Temp Directory & Spill-to-Disk

## Deterministic Memory Governance
By default DuckDB caps RAM at ~80% of host memory, which can trigger OOM kills inside cgroup-constrained containers if not tuned explicitly.
- Always set `SET memory_limit = '4GB';` (sized to 70–75% of container limit) and `SET threads = 4;` matching CPU quota.
- Configure `SET temp_directory = '/var/tmp/duckdb_spill';` on fast local NVMe so large hash joins, aggregations, and sorts spill cleanly instead of failing with `Out of Memory Error`.
- Cap spill space using `SET max_temp_directory_size = '20GB';` to protect host root partitions.

## Join & Aggregation Ordering
- Place the smaller build-side table on the right of hash joins (or rely on accurate Parquet statistics) and project only needed columns before joins so intermediate hash tables stay narrow.
- Prefer `preserve_insertion_order = false` for large ETL sorts/aggregations when row order is irrelevant, significantly reducing buffer pool pressure.
