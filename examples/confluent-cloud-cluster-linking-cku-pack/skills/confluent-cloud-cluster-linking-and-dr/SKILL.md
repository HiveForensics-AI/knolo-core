---
name: confluent-cloud-cluster-linking-and-dr
description: Achieve near-zero RPO cross-region Kafka disaster recovery on Confluent Cloud using offset-preserving Cluster Linking and automated consumer-group offset sync.
---
# Multi-Region DR with Cluster Linking

## Disaster Recovery
- Prefer native **Cluster Linking** over self-hosted MirrorMaker 2 on Confluent Cloud: Cluster Linking replicates topics **byte-for-byte with identical offsets** and synchronizes consumer-group offsets automatically, eliminating duplicate-processing offset translation bugs during regional failover.
- Test `confluent kafka link promote` (converting mirror topics to writable primaries) in staging DR drills and verify Schema Registry Exporter keeps schema IDs synchronized across regions.
- Monitor `cluster_link_mirror_topic_lag` and `link_state` via the Confluent Cloud Metrics API.
