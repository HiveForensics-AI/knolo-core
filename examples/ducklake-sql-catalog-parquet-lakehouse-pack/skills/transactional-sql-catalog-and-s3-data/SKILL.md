---
name: transactional-sql-catalog-and-s3-data
description: Back multi-writer DuckLake catalogs with PostgreSQL while keeping immutable Parquet files on S3/R2/GCS.
---
# PostgreSQL ACID Catalogs & Immutable S3 Parquet Data Layers

## Operational Guidance
- Use PostgreSQL (rather than local SQLite) as the DuckLake metadata catalog whenever multiple CI workers, ETL jobs, or BI DuckDB engines read and write concurrently, storing actual table data as immutable Parquet files in object storage.
- Keep DuckLake catalog database backups synchronized with object-storage retention so restoring the PostgreSQL catalog restores exact transactional table snapshots cleanly.
