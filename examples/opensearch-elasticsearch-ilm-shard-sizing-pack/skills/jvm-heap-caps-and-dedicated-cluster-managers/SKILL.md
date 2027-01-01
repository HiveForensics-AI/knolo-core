---
name: jvm-heap-caps-and-dedicated-cluster-managers
description: Maintain sub-second cluster state commits under heavy ingest.
---
# 31 GB Compressed-OOP Heap Ceiling & Cluster Manager Isolation

## Operational Guidance
- Cap JVM heap at 50% of RAM and never exceed ~31 GB so Compressed OOPs stay active and the remaining RAM serves OS filesystem page cache for Lucene segments.
- Run 3 dedicated cluster-manager nodes separate from data/ingest nodes and enforce cluster.routing.allocation.disk watermark alerts.
