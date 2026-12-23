# Parquet RowGroupPruning & Predicate Pushdown in DuckDB

## How RowGroupPruning Works
DuckDB reads Parquet footer metadata (min/max statistics per column chunk and per row group) before decompressing data pages. If a filter predicate falls outside a row group's `[min, max]` range, DuckDB skips the entire row group without disk or network I/O.

## Common Reasons Pruning Fails
- Applying expressions to the filter column (`WHERE date_trunc('day', ts) = '2026-12-01'` or `CAST(id AS VARCHAR) = '42'`) prevents pushdown; rewrite as range predicates on the raw column (`WHERE ts >= '2026-12-01' AND ts < '2026-12-02'`).
- Writing tiny row groups (e.g. 1,000 rows) creates footer overhead and destroys compression; writing gigantic unsorted row groups makes `[min, max]` spans overlap completely across all groups.
- Target 100,000 to 1,000,000 rows per row group (roughly 64–256 MB uncompressed) and sort data on the primary filter/join keys before `COPY ... TO ... (FORMAT PARQUET)`.

## Verification
Run `EXPLAIN ANALYZE` and verify `PARQUET_SCAN` reports pushed-down `Filters:` and reduced cardinality relative to total row count.
