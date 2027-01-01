---
name: external-labels-and-dedup-hygiene
description: Eliminate duplicate samples across HA Prometheus pairs cleanly.
---
# Replica External Labels & Querier Deduplication

## Operational Guidance
- Configure unique external_labels (cluster, replica) on every Prometheus instance and pass --query.replica-label=replica to Thanos Querier.
- Disable local Prometheus compaction (--storage.tsdb.min-block-duration=2h --storage.tsdb.max-block-duration=2h) whenever Thanos Sidecar uploads blocks to S3/GCS.
