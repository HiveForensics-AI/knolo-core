---
name: vlan-cluster-networks-and-bonding
description: Separate Harvester management/storage bonds from guest VM VLAN ClusterNetworks with LACP/MTU alignment.
---
# NIC Bonding, ClusterNetworks & End-to-End VLAN MTU Hygiene

## Operational Guidance
- Keep Harvester mgmt/storage traffic on dedicated redundant NIC bonds (802.3ad LACP or active-backup) separate from guest VM trunk ClusterNetworks so noisy guest traffic cannot disturb etcd or Longhorn replication.
- Match MTU (1500 or 9000 jumbo frames) consistently across physical top-of-rack switch ports, Harvester ClusterNetwork VLAN configs, and guest NICs to avoid silent TCP fragmentation stalls.
