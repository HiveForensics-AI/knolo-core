---
name: content-cluster-redundancy-and-headroom
description: Size Vespa content node groups, searchable-copies, and resource-limits disk/memory watermarks.
---
# Content-Cluster Redundancy & Disk/Memory Feed-Block Headroom

## Operational Guidance
- Keep Vespa content nodes well below default resource-limits disk (0.75) and memory (0.80) feed-block watermarks, because hitting the watermark blocks all document writes cluster-wide to protect stability.
- Use grouped content clusters with redundancy >= 2 and searchable-copies >= 2 so rolling OS upgrades or single-node failures maintain full search availability without re-indexing.
