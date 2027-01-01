---
name: zone-aware-ingesters-and-tenant-limits
description: Survive AZ outages during ingestion and stop one noisy tenant from OOMing the cluster.
---
# Zone-Aware Ingester Replication & Per-Tenant Cardinality Caps

## Operational Guidance
- Enable Grafana Mimir zone-aware replication across 3 availability zones with replication_factor=3 and enforce per-tenant max_global_series_per_user and ingestion_rate overrides.
- Keep ingester WAL on dedicated fast persistent volumes and roll out upgrades zone-by-zone with rollout-operator.
