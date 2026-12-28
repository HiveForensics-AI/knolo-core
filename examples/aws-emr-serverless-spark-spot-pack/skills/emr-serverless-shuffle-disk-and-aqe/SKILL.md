---
name: emr-serverless-shuffle-disk-and-aqe
description: Prevent No space left on device failures in AWS EMR Serverless by sizing spark.emr-serverless.executor.disk, enabling AQE, and bounding executor counts.
---
# Shuffle Disk Sizing & Spark Tuning

## Job Stability
- Set `spark.emr-serverless.executor.disk` (up to `200G` ephemeral or `spark.emr-serverless.executor.disk.type=shuffle_optimized` NVMe up to `2 TB`) explicitly for wide joins and sorts—default 20 GB worker disk fills quickly and triggers `FetchFailedException` retries.
- Keep `spark.sql.adaptive.enabled=true`, `spark.sql.adaptive.coalescePartitions.enabled=true`, and `spark.sql.adaptive.skewJoin.enabled=true` enabled alongside `spark.dynamicAllocation.maxExecutors`.
- Package Python dependencies into immutable `.tar.gz` virtualenvs (`venv-pack`) stored on S3 (`--archives s3://.../env.tar.gz#environment`) instead of running `pip install` at runtime.
