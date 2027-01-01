---
name: tsdb-v13-compactor-retention
description: Enforce deterministic 14-30 day log retention safely on object storage.
---
# TSDB v13 Compactor Retention & S3 Lifecycle Hygiene

## Operational Guidance
- Enable compactor retention_enabled: true with delete_request_store: s3 and matching schema_config store: tsdb (v13) rather than relying on blind S3 bucket TTLs that desync index chunks.
- Run Memcached for chunks-cache and results-cache in front of Query Frontend to accelerate dashboard LogQL metric queries.
