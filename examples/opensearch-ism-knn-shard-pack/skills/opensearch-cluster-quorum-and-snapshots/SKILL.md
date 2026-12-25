---
name: opensearch-cluster-quorum-and-snapshots
description: Harden OpenSearch availability with 3 dedicated cluster-manager nodes, automated S3 snapshots, and dynamic mapping limits.
---
# Cluster Quorum, Snapshots & Mapping Explosion Guards

## Operational Resilience
- Isolate 3 dedicated `cluster_manager` nodes from heavy data/ingest workloads so GC pauses on data nodes never trigger split-brain elections.
- Set `index.mapping.total_fields.limit` (default 1000) and disable unindexed dynamic sub-objects (`"dynamic": "strict"` or `flat_object`) to prevent cluster-state mapping explosions.
- Configure Snapshot Management (SM) hourly/daily incremental snapshots to object storage and test full index restore quarterly.
