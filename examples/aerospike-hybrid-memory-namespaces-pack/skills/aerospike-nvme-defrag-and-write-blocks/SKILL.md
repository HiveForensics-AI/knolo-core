---
name: aerospike-nvme-defrag-and-write-blocks
description: Avoid NVMe latency spikes and disk exhaustion in Aerospike by sizing write-block-size, defrag-lwm-pct, and defrag-sleep accurately.
---
# NVMe Write-Block & Defragmentation Tuning

## Storage Performance
- Match `write-block-size` (`128K`–`1M`) to average record size and SSD erase-block alignment so small-record updates do not suffer extreme write amplification.
- Keep `defrag-lwm-pct` at `50%` (default) and never push it above `60%` without load testing, as aggressive defragmentation multiplies SSD IOPS and accelerates drive wear.
- Monitor `device_available_pct` (keep `> 20%`) and `defrag-q` depth per namespace; add capacity before `min-avail-pct` triggers `stop-writes`.
