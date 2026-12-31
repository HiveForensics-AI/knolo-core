---
name: staging-buckets-and-state-restoration
description: Enable S3/GCS staging with Parquet file_format for warehouse loads and rely on destination-synced dlt state.
---
# Parquet Staging Buckets & Stateless Runner State Sync

## Operational Guidance
- Configure staging object storage (S3/GCS/Azure Blob) with loader_file_format='parquet' for Snowflake, BigQuery, Redshift, and DuckDB/MotherDuck destinations to maximize load throughput and cut ingestion cost.
- Run dlt pipelines on ephemeral Kubernetes/GitHub Actions runners with state stored in the destination (_dlt_pipeline_state) and alert on load_info.has_failed_jobs.
