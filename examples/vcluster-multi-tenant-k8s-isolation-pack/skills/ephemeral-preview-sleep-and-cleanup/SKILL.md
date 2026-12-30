---
name: ephemeral-preview-sleep-and-cleanup
description: Use auto-sleep schedules and owner-referenced namespaces to reclaim idle vCluster compute automatically.
---
# Idle Auto-Sleep & Leak-Free Tenant Teardown

## Operational Guidance
- Configure inactivity auto-sleep (`sleepMode.autoSleep.afterInactivity: 3600`) for pull-request and dev vClusters so deployments scale to zero outside working hours while waking transparently on the next `kubectl` request.
- Verify that finalizers on tenant PVCs and LoadBalancer Services clear cleanly during `vcluster delete --delete-namespace` so orphaned cloud volumes and static IPs do not accumulate in the host cloud account.
