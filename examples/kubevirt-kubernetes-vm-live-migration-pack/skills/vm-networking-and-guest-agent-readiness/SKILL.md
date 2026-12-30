---
name: vm-networking-and-guest-agent-readiness
description: Pair masquerade/Multus interfaces with qemu-guest-agent readiness probes and NetworkPolicies.
---
# KubeVirt VM Networking & Guest-Agent Health Verification

## Operational Guidance
- Install and start qemu-guest-agent inside golden VM images so KubeVirt reports real guest IP addresses, supports filesystem freeze (fsfreeze) during live volume snapshots, and executes clean ACPI shutdowns.
- Use pod-network masquerade for standard Kubernetes Service exposure and add Multus secondary bridge/SR-IOV interfaces only for workloads requiring L2 adjacency or line-rate NIC bypass.
