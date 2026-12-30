---
name: global-zone-control-plane-architecture
description: Separate Kuma Global CP policy authoring from autonomous Zone CPs connected over KDS mTLS.
---
# Kuma Global/Zone Control-Plane Resilience & KDS Security

## Operational Guidance
- Deploy a Kuma Global Control Plane (backed by PostgreSQL) to distribute policies over Kuma Discovery Service (KDS) mTLS to regional Zone Control Planes so local zones continue routing traffic even if the Global CP is temporarily unreachable.
- Keep ZoneIngress and ZoneEgress deployments scaled across availability zones with PodDisruptionBudgets so cross-zone mTLS hops and controlled external egress stay highly available.
