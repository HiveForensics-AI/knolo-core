---
name: atomic-upgrades-and-release-history-caps
description: Keep etcd Secret bloat under control and prevent half-upgraded releases.
---
# Atomic Rollbacks, Hooks & Release Secret History Caps

## Operational Guidance
- Pass --atomic --timeout 5m --history-max 10 on Helm upgrades so failed rollouts revert automatically and old release Secrets do not bloat kube-apiserver memory.
- Avoid lookup() side effects when rendering charts for GitOps tools like Argo CD or Flux where cluster state is unavailable at template time.
