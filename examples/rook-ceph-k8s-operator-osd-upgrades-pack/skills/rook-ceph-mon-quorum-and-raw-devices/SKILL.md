---
name: rook-ceph-mon-quorum-and-raw-devices
description: Build resilient Rook-Ceph Kubernetes clusters using odd Mon counts across topology zones, dedicated raw NVMe disks, and proper OSD memory targets.
---
# Rook-Ceph Cluster Topology & Hardware Hygiene

## Architecture Invariants
- Deploy `mon.count: 3` (or `5` for large clusters) with `allowMultiplePerNode: false` and explicit `topologySpreadConstraints` across availability zones/racks in `rook` CephCluster CRDs so a single node or rack outage never breaks Monitor quorum.
- Provision OSDs strictly on **raw, unformatted, dedicated block devices** (`useAllDevices: false` with explicit `deviceFilter` or `devices:` list) rather than hostPath directories, ensuring at least 4–8 GiB RAM (`osd_memory_target`) and 1–2 CPU cores per OSD.
- Keep `failureDomain: host` (or `zone`) with `replicated.size: 3` and `min_size: 2` on all production CephBlockPools and CephFilesystem data pools—never run `size: 2, min_size: 1` for critical data.
