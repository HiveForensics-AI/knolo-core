---
name: bulk-copy-parquet-staging-and-concurrency-caps
description: Leverage Sling native bulk loaders (COPY/Parquet staging) and bound source_options concurrency to protect OLTP primaries.
---
# Native Bulk Loaders & Read-Replica Concurrency Caps

## Operational Guidance
- Point Sling source connections at a PostgreSQL/MySQL read replica with bounded concurrency and batch_limit settings so multi-gigabyte warehouse extracts never degrade customer OLTP latency.
- Configure S3/GCS/Azure temporary staging buckets with Parquet format when loading Snowflake, BigQuery, Redshift, or DuckDB for order-of-magnitude faster ingestion.
