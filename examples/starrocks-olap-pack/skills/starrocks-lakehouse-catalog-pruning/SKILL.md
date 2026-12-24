# StarRocks External Iceberg & Hive Catalog Pruning

## Operational Rules
- Enable Data Cache on local NVMe disks for object-store reads (S3/GCS) and size cache blocks to match Parquet row-group stripes to cut p99 latency.
- Keep Iceberg manifest metadata caching enabled with bounded TTL so repeated dashboard queries avoid full S3 manifest listing round-trips.
- Push partition predicates and dictionary-encoded filters directly into Parquet page indexes; avoid wrapping partition columns in non-monotonic UDFs.
- Collect external table histograms via `ANALYZE EXTERNAL TABLE` so the CBO chooses broadcast joins for small dimension tables rather than shuffle joins.

## Verification Checklist
- Check query profile `DataCacheReadBytes` vs `RawBytesRead` hit ratio exceeds 70 percent on warm workloads.
- Verify `FilteredRows` in `HDFS_SCAN_NODE` confirms partition and row-group pruning worked as expected.\n