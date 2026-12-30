---
name: erasure-coding-and-vacuum-compaction
description: Convert cold SeaweedFS volumes to 10+4 Reed-Solomon erasure coding and schedule vacuum compaction.
---
# Cold-Volume Erasure Coding & Vacuum Compaction

## Operational Guidance
- Run ec.encode via weed shell on read-only/cold volumes (-fullPercent=95 -quietFor=1h) to drop storage overhead from 3x replication down to 1.4x (10 data + 4 parity shards) distributed across racks.
- Monitor deleted-byte ratios per volume and tune volume.vacuum (garbageThreshold=0.3) so high-churn workloads reclaim deleted needle space without starving live write I/O.
