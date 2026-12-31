---
name: storage-pool-thin-provisioning-and-network-separation
description: Isolate DRBD replication traffic onto dedicated high-MTU NICs and monitor thin LVM/ZFS pool headroom.
---
# Dedicated Replication Networks & Thin-Pool Capacity Guardrails

## Operational Guidance
- Assign a dedicated PrefNic interface (10/25GbE VLAN with MTU 9000) for DRBD sync traffic so multi-terabyte resyncs do not saturate Kubernetes pod networking or etcd heartbeats.
- Alert when LVM thin-pool data or metadata utilization exceeds 75%, because an exhausted thin metadata pool transitions volumes read-only across the node.
