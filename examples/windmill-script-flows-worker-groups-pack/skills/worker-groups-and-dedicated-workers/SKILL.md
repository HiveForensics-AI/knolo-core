---
name: worker-groups-and-dedicated-workers
description: Separate high-frequency API scripts onto dedicated workers and isolate untrusted or heavy jobs in tagged worker groups.
---
# Worker-Group Isolation & Dedicated Low-Latency Workers

## Operational Guidance
- Create distinct Windmill worker groups (default, high-mem, gpu, private-vpc) with explicit tags on scripts/flows so memory-heavy ETL jobs cannot starve latency-sensitive webhook handlers.
- Assign dedicated_worker mode for high-throughput, sub-second scripts to eliminate process-spawn overhead while keeping job_timeout and cgroup memory caps enforced on general worker pools.
