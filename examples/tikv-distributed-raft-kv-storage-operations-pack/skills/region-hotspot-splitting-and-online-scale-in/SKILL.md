---
name: region-hotspot-splitting-and-online-scale-in
description: Split hot TiKV Regions cleanly and drain stores via PD offline state before hardware removal.
---
# Hotspot Region Mitigation & Safe Store Decommissioning

## Operational Guidance
- Detect read/write hotspots with pd-ctl hot read/write and enable load-based Region splitting or key-prefix hashing so monotonic timestamps do not bottleneck a single Raft leader.
- Always decommission a TiKV node by marking the store offline in PD and waiting for its state to reach Tombstone (0 Regions remaining) before stopping the process or wiping disks.
