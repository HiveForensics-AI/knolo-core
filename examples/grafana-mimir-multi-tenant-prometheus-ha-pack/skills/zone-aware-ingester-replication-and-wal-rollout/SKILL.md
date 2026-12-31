---
name: zone-aware-ingester-replication-and-wal-rollout
description: Enable zone-aware ingester replication across 3 AZs and use rollout-operator for zero-gap upgrades.
---
# Zone-Aware Ingester Replication & Rollout-Operator Safety

## Operational Guidance
- Configure ingester.ring.zone_awareness_enabled=true across 3 availability zones with replication_factor=3 so losing a full AZ preserves both write quorum and in-memory tail queries.
- Use Grafana rollout-operator for ingester and store-gateway StatefulSet upgrades, ensuring WAL replay completes and ring state returns to ACTIVE before advancing the next zone.
