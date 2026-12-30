---
name: ceph-public-cluster-networks-and-osd-limits
description: Separate Proxmox Ceph public/cluster 10GbE+ networks, enterprise PLP NVMe OSDs, and nearfull thresholds.
---
# Hyper-Converged Ceph Network Isolation & OSD Reliability

## Operational Guidance
- Use power-loss-protected (PLP) enterprise SSD/NVMe drives for Ceph OSDs and WAL/DB devices rather than consumer drives, because Ceph synchronous O_DIRECT writes collapse consumer SSD latency under load.
- Keep Ceph pool size=3 min_size=2 across at least 3 hosts, cap cluster utilization below 70% so a single-host failure can rebalance without hitting mon_osd_nearfull_ratio (85%), and isolate Ceph cluster replication traffic onto its own VLAN/NIC.
