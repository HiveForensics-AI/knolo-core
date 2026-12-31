---
name: placement-driver-location-labels-and-raft-quorum
description: Configure PD location-labels across zones/racks so TiKV Multi-Raft replicas never co-locate in one failure domain.
---
# Placement Driver Topology Labels & Multi-Raft Quorum Safety

## Operational Guidance
- Define replication.location-labels (zone, rack, host) in Placement Driver (PD) with max-replicas=3 (or 5 for geo-distributed clusters) so every Raft Region spreads cleanly across independent failure domains.
- Run an odd number of PD nodes (3 or 5) on dedicated low-latency NVMe disks separated from heavy TiKV store I/O to avoid TSO timestamp oracle stalls.
