---
name: nvme-cache-and-writeback-durability
description: Configure JuiceFS local NVMe read caches safely and restrict --writeback mode to non-critical scratch workloads.
---
# Local NVMe Cache Sizing & Writeback Durability Tradeoffs

## Operational Guidance
- Pin --cache-dir to dedicated local NVMe with --cache-size capped below 80% of free disk and --free-space-ratio 0.2, and use --prefetch 2 for sequential AI training dataset reads.
- Avoid --writeback on shared mutable data or preemptible GPU nodes because uncommitted local chunks vanish if the node crashes before background upload finishes; keep synchronous object-store flush for durable checkpoints.
