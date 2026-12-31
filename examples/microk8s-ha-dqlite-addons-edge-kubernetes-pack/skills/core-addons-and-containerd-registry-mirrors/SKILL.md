---
name: core-addons-and-containerd-registry-mirrors
description: Enable minimal required MicroK8s addons (dns, rbac, hostpath-storage/rook, metallb) and configure private registries.
---
# Minimal Addon Surface & Private OCI Registry Configuration

## Operational Guidance
- Enable rbac and dns early, keeping optional addons minimal and configuring containerd private registry hosts cleanly under /var/snap/microk8s/current/args/certs.d/<registry>/hosts.toml.
- Replace single-node hostpath-storage with distributed CSI storage (Mayastor/Longhorn/Rook-Ceph) before running stateful workloads across multi-node HA clusters.
