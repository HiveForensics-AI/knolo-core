---
name: upgrade-drains-and-volume-expansion
description: Patch Kubernetes worker nodes without breaking attached RWO volumes.
---
# Safe CSI Node Drains & Offline/Online Volume Expansion

## Operational Guidance
- Verify all Longhorn volumes report Healthy (zero degraded replicas) before draining the next worker node during rolling OS updates.
- Test PVC resize workflows on staging StorageClasses with allowVolumeExpansion: true and verify filesystem growth inside pods.
