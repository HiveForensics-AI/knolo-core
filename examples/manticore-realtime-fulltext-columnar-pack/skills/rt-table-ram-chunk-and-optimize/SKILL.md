---
name: rt-table-ram-chunk-and-optimize
description: Tune Manticore Real-Time table rt_mem_limit, optimize_cutoff, and binary-log flush modes.
---
# Real-Time Table RAM Chunks, Optimize Cutoff & Binlog Durability

## Operational Guidance
- Size rt_mem_limit (for example 256M-1G per hot RT table) relative to host RAM and configure auto_optimize / optimize_cutoff so disk chunks compact steadily instead of fragmenting into hundreds of tiny segments.
- Keep binlog_flush tuned to your durability SLO (sync every transaction vs 1-second flush) and verify clean shutdowns so Manticore never has to replay gigabytes of uncompacted RT binlogs on startup.
