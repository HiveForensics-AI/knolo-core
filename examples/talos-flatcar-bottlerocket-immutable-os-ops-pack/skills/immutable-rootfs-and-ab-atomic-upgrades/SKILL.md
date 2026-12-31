---
name: immutable-rootfs-and-ab-atomic-upgrades
description: Manage Bottlerocket and Flatcar A/B partition upgrades with coordinated Kubernetes drain operators.
---
# A/B Atomic OS Upgrades & Coordinated Node Draining

## Operational Guidance
- Orchestrate OS upgrades through Brupop (Bottlerocket Update Operator) or Flatcar Linux Update Operator (FLUO) with PodDisruptionBudgets and maxUnavailable=1 so A/B partition reboots never break quorum.
- Rely on dm-verity/read-only rootfs and automatic bootloader fallback on failed boots, keeping all mutable state strictly on dedicated data volumes (/var/lib/containerd, CSI PVCs).
