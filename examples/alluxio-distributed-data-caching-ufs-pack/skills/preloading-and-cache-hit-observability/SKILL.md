---
name: preloading-and-cache-hit-observability
description: Pre-warm Alluxio workers via distributed load jobs and alert on cache-hit ratio drops and eviction thrash.
---
# Distributed Pre-Warming & Cache-Hit Ratio Observability

## Operational Guidance
- Run distributed Alluxio load jobs ahead of multi-node GPU training epochs with --bandwidth caps so pre-warming fills NVMe caches cleanly without throttling live serving traffic on S3.
- Monitor alluxio_worker_bytes_read_cache versus bytes_read_ufs and page eviction rates; if evictions surge inside a single epoch, increase total worker NVMe capacity or filter unnecessary columns/files out of the cache.
