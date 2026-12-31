---
name: fair-spill-pool-and-partition-concurrency
description: Configure FairSpillPool and DiskManager bounds so large DataFusion sorts and hash joins spill cleanly instead of OOMing.
---
# FairSpillPool Memory Budgets & Spill-to-Disk Safety

## Operational Guidance
- Attach a RuntimeEnv with FairSpillPool sized to 70-80% of container memory and a dedicated NVMe DiskManager spill path so concurrent multi-tenant aggregations and joins degrade gracefully to disk.
- Align target_partitions to available vCPUs (not oversubscribed host cores in cgroups) and inspect EXPLAIN ANALYZE output to verify RepartitionExec and CoalesceBatchesExec efficiency.
