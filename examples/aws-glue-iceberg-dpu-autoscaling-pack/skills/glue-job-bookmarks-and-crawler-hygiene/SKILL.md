---
name: glue-job-bookmarks-and-crawler-hygiene
description: Stop AWS Glue small-file slowdowns and Crawler schema surprises using groupFiles=inPartition, explicit Iceberg/DDL schemas, and clean Job Bookmarks.
---
# Incremental State & Schema Stability

## Ingestion Hygiene
- Avoid running recurring **Glue Crawlers** on mature production tables—Crawlers burn DPUs listing S3 and can unexpectedly split tables or flip column types (`int` -> `string`) on a single malformed file; manage schemas explicitly via **Apache Iceberg** / Terraform / dbt DDL.
- When processing millions of tiny S3 files in Glue, enable `groupFiles: "inPartition"` (`groupSize: 134217728`) on DynamicFrames so Spark reads 128 MB combined splits instead of launching 100,000 tiny tasks.
- When using **Glue Job Bookmarks** (`--job-bookmark-option=job-bookmark-enable`), always call `job.init(...)` and `job.commit()` cleanly and test bookmark pause/rewind behavior before backfills.
