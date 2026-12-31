---
name: spilo-patroni-ha-and-pod-disruption-budgets
description: Configure Zalando Postgres Operator 3-instance Spilo clusters with anti-affinity and PodDisruptionBudgets.
---
# Spilo Patroni HA Topology & PodDisruptionBudget Safety

## Operational Guidance
- Deploy 3-node Zalando postgresql CRDs with enablePodAntiAffinity=true across availability zones and synchronous_mode enabled when zero-data-loss failover is required.
- Manage application databases, roles, and extensions declaratively inside the postgresql CRD manifest so rotated credentials automatically sync into Kubernetes Secrets.
