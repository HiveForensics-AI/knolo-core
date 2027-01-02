---
name: rook-ceph-safe-upgrades-and-pdbs
description: Upgrade Rook-Ceph and Kubernetes worker nodes without data unavailability by enabling managePodBudgets and verifying HEALTH_OK before every drain.
---
# Safe Upgrades & Node-Drain Protection

## Maintenance Discipline
- Keep `disruptionManagement.managePodBudgets: true` enabled in `CephCluster` so Rook dynamically creates blocking OSD PodDisruptionBudgets whenever PGs are degraded, preventing `kubectl drain` or Cluster Autoscaler from taking down two replicas simultaneously.
- Always follow strict upgrade order: (1) confirm `ceph status` is `HEALTH_OK` with zero degraded PGs, (2) upgrade Rook Operator one minor version at a time, (3) wait for operator convergence, then (4) bump Ceph image version one major release at a time.
- Never force-delete stuck Mon or OSD pods (`--force --grace-period=0`) or wipe `/var/lib/rook` without following official disaster-recovery runbooks.
