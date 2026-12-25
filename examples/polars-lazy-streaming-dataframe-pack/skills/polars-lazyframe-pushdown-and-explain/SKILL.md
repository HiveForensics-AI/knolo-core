---
name: polars-lazyframe-pushdown-and-explain
description: Maximize Polars performance and minimize RAM by starting pipelines with scan_parquet/scan_ndjson and verifying explain() pushdowns.
---
# Polars LazyFrame Pushdown & Plan Inspection

## Query Optimization
- Always start `polars` ETL pipelines with lazy scans (`pl.scan_parquet`, `pl.scan_ipc`, `pl.scan_csv`) instead of eager `read_*` so projection and predicate pushdown prune Parquet row groups and unused columns before allocation.
- Inspect `lf.explain(optimized=True)` in CI or profiling runs to confirm filters sit directly inside `PARQUET SCAN` nodes rather than after wide joins or UDFs.
- Avoid Python `map_elements` UDFs in hot paths; express transforms via native Polars expressions (`when/then/otherwise`, `str`, `list`, `struct`) to stay inside parallel Rust SIMD kernels.
