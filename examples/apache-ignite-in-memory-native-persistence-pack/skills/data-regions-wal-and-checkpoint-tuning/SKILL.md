---
name: data-regions-wal-and-checkpoint-tuning
description: Eliminate page-replacement stalls by sizing Ignite off-heap memory and isolating WAL I/O.
---
# Off-Heap Data Regions, WAL Isolation & Checkpointing

## Operational Guidance
- Mount Ignite WAL (walPath) and WAL archive on separate fast NVMe devices from the main persistence storagePath and tune checkpointingPageBufferSize.
- Size DataRegionConfiguration maxSize to leave room for OS page cache and JVM heap, alerting when dirty pages approach checkpoint throttling thresholds.
