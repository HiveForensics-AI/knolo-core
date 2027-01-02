# Small-File Compaction, Deletion Vectors & Liquid Clustering

## Eliminating Metadata & Scan Amplification
- Streaming micro-batches produce thousands of tiny Parquet files that slow driver file-listing and S3 GET throughput. Schedule periodic `OPTIMIZE <table>` targeting 128 MB–512 MB file sizes (or enable `delta.autoOptimize.optimizeWrite` and `autoCompact`).
- Prefer **Liquid Clustering** (`CLUSTER BY (tenant_id, event_date)`) over rigid Hive-style directory partitioning on new Delta 3.x tables so clustering keys can evolve without rewriting historical data and skewed partitions do not explode file counts.
- Enable Deletion Vectors (`delta.enableDeletionVectors = true`) for frequent `MERGE`/`DELETE`/`UPDATE` workloads so point deletes mark row bitmaps instead of rewriting entire 256 MB Parquet files.\n