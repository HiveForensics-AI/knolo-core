---
name: dynamic-secret-leases-and-rollout-targets
description: Use VaultDynamicSecret with renewalPercent and rolloutRestartTargets for zero-downtime credential rotation.
---
# Dynamic Lease Renewal & Graceful Rollout-Restart Triggers

## Operational Guidance
- Prefer VaultDynamicSecret (database, AWS STS, PKI mounts) with explicit renewalPercent (for example 67) and allowStaticCreds only where external SaaS APIs lack dynamic brokers.
- List explicit Deployment/StatefulSet rolloutRestartTargets on VaultStaticSecret and VaultDynamicSecret CRDs (with PodDisruptionBudgets in place) so rotated secrets roll into running pods cleanly without manual restarts.
