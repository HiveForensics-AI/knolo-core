# Connector Partition Pruning & Small-File Compaction

## Maximizing Scan Throughput
- Avoid wrapping partition columns in functions (`WHERE date_format(dt, '%Y-%m') = '2026-12'`); filter directly on raw partition columns so the Hive/Iceberg connector prunes splits before scheduling tasks.
- Compact small Iceberg/Parquet files via `ALTER TABLE ... EXECUTE optimize(file_size_threshold => '100MB')` so Trino spends CPU scanning data instead of opening tens of thousands of tiny S3 objects.\n