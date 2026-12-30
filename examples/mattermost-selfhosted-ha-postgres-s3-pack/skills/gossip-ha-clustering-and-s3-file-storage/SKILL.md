---
name: gossip-ha-clustering-and-s3-file-storage
description: Run multi-node Mattermost clusters with encrypted gossip transport, PostgreSQL HA, and S3 object storage.
---
# Encrypted Gossip HA Clustering & S3 File-Store Offload

## Operational Guidance
- Back multi-node Mattermost HA clusters with managed PostgreSQL (plus read replicas configured in SqlSettings.DataSourceReplicas) and S3/MinIO FileSettings rather than local disk attachments so any app node can be replaced cleanly.
- Enable ClusterSettings.UseExperimentalGossip with encrypted gossip transport and matching config.json stored in the database (MM_CONFIG=postgres://...) so cluster nodes never drift out of sync.
