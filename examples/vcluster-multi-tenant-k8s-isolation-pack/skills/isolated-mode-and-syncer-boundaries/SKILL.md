---
name: isolated-mode-and-syncer-boundaries
description: Enable vCluster isolated control plane, PodSecurity standards, and minimal resource syncer permissions.
---
# vCluster Isolation Mode & Minimal Host Syncer Scope

## Operational Guidance
- Enable `policies.podSecurityStandard: restricted`, `policies.networkPolicy.enabled: true`, and `policies.resourceQuota.enabled: true` in `vcluster.yaml` so tenant workloads synced to the host namespace cannot escalate privileges or reach host-cluster internal services.
- Sync only required workload resources (`pods`, `services`, `ingresses`, `persistentVolumeClaims`) to the host cluster while keeping CRDs, RBAC, and secrets isolated inside the virtual API server's backing store.
