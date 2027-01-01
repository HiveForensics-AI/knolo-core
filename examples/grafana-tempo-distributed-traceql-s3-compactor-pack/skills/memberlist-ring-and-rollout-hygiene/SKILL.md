---
name: memberlist-ring-and-rollout-hygiene
description: Avoid dropped spans or ring-token conflicts during Tempo upgrades.
---
# Memberlist Hash Ring Stability & Safe Ingester Rollouts

## Operational Guidance
- Use Kubernetes headless services for memberlist_join_members with maxUnavailable=1 and graceful lifecycler shutdown so Ingesters flush WAL blocks cleanly before terminating.
- Validate tempo-config.yaml and alert on tempo_discarded_spans_total across all tenants.
