---
name: pdb-protection-and-eviction-caps
description: Protect stateful and critical workloads with PodDisruptionBudgets, namespace exclusions, and eviction rate limits.
---
# PodDisruptionBudget Guardrails & Eviction Blast-Radius Caps

## Operational Guidance
- Set maxNoOfPodsToEvictPerNode (e.g. 3-5) and maxNoOfPodsToEvictPerNamespace in DeschedulerPolicy and explicitly exclude kube-system, local-storage pods, and stateful database namespaces.
- Run Descheduler in --dry-run mode first after any policy edit and confirm every evictable Deployment has a healthy PodDisruptionBudget (minAvailable or maxUnavailable) and readiness probe.
