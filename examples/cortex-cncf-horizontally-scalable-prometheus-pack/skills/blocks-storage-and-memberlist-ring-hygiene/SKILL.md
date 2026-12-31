---
name: blocks-storage-and-memberlist-ring-hygiene
description: Standardize CNCF Cortex on the S3/GCS Blocks storage engine with Memberlist gossip and zone-aware replication.
---
# Cortex Blocks Engine, Memberlist Gossip & Zone Awareness

## Operational Guidance
- Run Cortex on the Blocks storage engine backed by S3/GCS with memberlist gossip (reducing external Consul/etcd dependencies) and zone-aware ingester replication across 3 availability zones.
- Keep ingester WAL volumes on persistent SSD PVCs with controlled graceful shutdowns so rolling upgrades flush or replay TSDB heads without losing recent series.
