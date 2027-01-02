---
name: questdb-time-series-sql-and-os-limits
description: Unlock sub-millisecond QuestDB analytics with designated-timestamp filters, ASOF JOIN/LATEST ON, and properly raised Linux mmap limits.
---
# Time-Series SQL & OS Tuning

## Query & Host Hygiene
- Always filter queries on the designated timestamp column (`WHERE ts IN '2026-12-26'` or `ts >= dateadd('h', -1, now())`) so QuestDB prunes partitions and uses binary search on timestamps.
- Use native `SAMPLE BY`, `LATEST ON ts PARTITION BY sym`, and `ASOF JOIN` for tick/OHLCV analytics instead of expensive generic SQL window self-joins.
- Raise Linux `vm.max_map_count` (`>= 1048576`) and `nofile` (`>= 1048576`) on QuestDB hosts because every column file in every active partition is memory-mapped.
