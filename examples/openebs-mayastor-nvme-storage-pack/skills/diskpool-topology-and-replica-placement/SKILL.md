---
name: diskpool-topology-and-replica-placement
description: Spread Mayastor DiskPools across failure-domain zones and match StorageClass repl counts to pool count.
---
# DiskPool Topology Spread & Replica Rebuild Guardrails

## Operational Guidance
- Label storage nodes with topology.kubernetes.io/zone and create one dedicated raw-NVMe DiskPool per node across at least three zones so repl: 3 StorageClasses survive both disk and zone outages.
- Monitor mayastor_disk_pool_status and degraded volume replica counts via Prometheus and avoid draining a second storage node until active replica rebuilds finish returning to Online state.
