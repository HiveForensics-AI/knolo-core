---
name: athena-columnar-parquet-and-partition-projection
description: Slash AWS Athena query bills 95% and speed scans 10x by converting JSON/CSV logs to 128-512 MB Parquet files and enabling Partition Projection.
---
# AWS Athena Columnar Storage & Partition Projection

## Scan Cost Reduction
- Never query raw gzipped JSON/CSV logs directly at scale in `athena` (which charges `$5/TB` scanned)—convert landing data via CTAS/Firehose/Glue into **Apache Parquet** (or **Apache Iceberg**) compressed with `ZSTD`/`SNAPPY`, targeting `128 MB–512 MB` files to eliminate S3 small-file LIST/GET overhead.
- Enable **Partition Projection** (`projection.enabled = true`) on date/region-structured S3 tables (CloudTrail, ALB logs, VPC Flow Logs) so Athena computes partition paths in memory without slow `MSCK REPAIR TABLE` calls or bloated Glue Catalog partition metadata.
- Always filter on partition keys (`dt >= '2026-12-01'`) and project explicit columns instead of `SELECT *`.
