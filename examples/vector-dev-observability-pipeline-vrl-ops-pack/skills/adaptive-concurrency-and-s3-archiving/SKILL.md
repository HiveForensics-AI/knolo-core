---
name: adaptive-concurrency-and-s3-archiving
description: Protect downstream APIs from bursts while retaining full raw compliance logs.
---
# Adaptive Request Concurrency & Low-Cost S3 Archiving

## Operational Guidance
- Enable Vector adaptive request concurrency on HTTP sinks and tee raw logs directly to compressed S3/Parquet buckets before applying aggressive indexing filters for hot search.
- Scrape Vector internal_metrics to monitor buffer utilization and dropped event counters.
