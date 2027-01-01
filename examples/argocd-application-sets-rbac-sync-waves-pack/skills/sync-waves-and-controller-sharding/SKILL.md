---
name: sync-waves-and-controller-sharding
description: Order schema migrations cleanly and keep reconciliation loops fast across clusters.
---
# Deterministic Sync Waves & Controller Sharding at Scale

## Operational Guidance
- Use argocd.argoproj.io/sync-wave annotations alongside PreSync Job hooks with HookSucceeded cleanup policies for database migrations.
- Enable Argo CD application-controller sharding and Redis HA once cluster count or managed resource count pushes reconciliation queue latency above 30 seconds.
