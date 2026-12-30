---
name: parquet-compaction-and-partition-keys
description: Tune OpenObserve ZO_FILE_PUSH_INTERVAL, compactor merge windows, and partition keys for fast SQL scans.
---
# Parquet Compaction Hygiene & Partition-Key Selection

## Operational Guidance
- Choose low-cardinality partition keys (for example env, service) rather than high-cardinality pod names so OpenObserve writes compact 64-256 MB Parquet files instead of thousands of tiny S3 objects.
- Monitor compactor backlog and S3 PUT/LIST counts, keeping ZO_COMPACT_ENABLED=true on dedicated compactor pods in HA deployments so querier pods do not contend with merge I/O.
