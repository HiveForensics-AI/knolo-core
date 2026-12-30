---
name: backing-store-and-ha-control-plane
description: Choose between embedded SQLite, embedded etcd, and external PostgreSQL/MySQL backing stores for production vClusters.
---
# Virtual Control-Plane Backing Store & HA Sizing

## Operational Guidance
- Use embedded SQLite only for ephemeral CI/preview vClusters; switch long-lived or multi-replica HA virtual clusters (`controlPlane.statefulSet.highAvailability.replicas: 3`) to embedded etcd or external PostgreSQL with automated snapshots.
- Monitor virtual API server latency and syncer reconciliation queue depth separately from the host cluster so one noisy tenant controller loop cannot starve host-level scheduler or API server budgets.
