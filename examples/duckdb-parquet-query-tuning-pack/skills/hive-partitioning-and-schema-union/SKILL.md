# Hive Partitioning, Globbing & Union-By-Name Safety

## Multi-File Parquet Hygiene
- Enable `hive_partitioning = true` when directory paths follow `key=value` layout (`dt=2026-12-23/region=us/*.parquet`) so DuckDB prunes entire files at path-glob time before opening footers.
- When schemas evolve across partitions (added nullable columns or reordered columns), pass `union_by_name = true` in `read_parquet(..., union_by_name = true)` to avoid positional column mismatch errors.
- Avoid reading thousands of tiny 50 KB Parquet files over S3/HTTP; compact upstream partitions into 128–512 MB files to minimize HEAD/GET request latency and metadata parsing cost.
