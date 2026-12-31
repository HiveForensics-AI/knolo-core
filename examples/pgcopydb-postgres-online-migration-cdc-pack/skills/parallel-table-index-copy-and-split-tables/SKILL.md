---
name: parallel-table-index-copy-and-split-tables
description: Tune pgcopydb --table-jobs, --index-jobs, and --split-tables-larger-than for multi-terabyte Postgres transfers.
---
# Parallel Copy Concurrency & Large-Table Range Splitting

## Operational Guidance
- Size --table-jobs, --index-jobs, and --restore-jobs to match target CPU/IOPS while setting --split-tables-larger-than (e.g., 10 GB) so monolithic tables copy across parallel worker chunks instead of bottlenecking on one thread.
- Pre-tune target PostgreSQL for bulk load (elevated max_wal_size, maintenance_work_mem, checkpoint_timeout, synchronous_commit=off during initial copy) and restore production durability settings before cutover.
