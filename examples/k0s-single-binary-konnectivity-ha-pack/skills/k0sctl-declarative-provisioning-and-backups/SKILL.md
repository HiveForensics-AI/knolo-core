---
name: k0sctl-declarative-provisioning-and-backups
description: Manage k0s clusters declaratively with pinned k0sctl.yaml manifests and automated k0s backup snapshots.
---
# Declarative k0sctl Lifecycle & Automated Control-Plane Backups

## Operational Guidance
- Version-control k0sctl.yaml with pinned k0s release versions, explicit spec.k0s.config CNI/network CIDRs (Calico or Kube-Router), and external load balancer addresses (controlPlaneLoadBalancing or kube-vip).
- Schedule automated k0s backup --save-path runs on a controller node to capture both etcd snapshots and PKI certificates into encrypted off-host storage, and test k0s restore in staging.
