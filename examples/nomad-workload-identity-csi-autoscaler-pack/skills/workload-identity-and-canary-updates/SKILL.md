---
name: workload-identity-and-canary-updates
description: Eliminate static Vault tokens and roll back broken allocations automatically.
---
# Native Workload Identity JWTs & Canary Update Stanzas

## Operational Guidance
- Authenticate Nomad tasks directly to Vault and Consul using per-allocation Workload Identity JWTs scoped to namespace, job, and task claims.
- Configure update stanzas with canary, auto_revert = true, healthy_deadline, and max_parallel so unhealthy allocations roll back without manual intervention.
