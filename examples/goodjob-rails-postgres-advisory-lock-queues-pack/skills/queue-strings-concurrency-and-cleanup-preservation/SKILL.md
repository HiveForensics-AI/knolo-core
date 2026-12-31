---
name: queue-strings-concurrency-and-cleanup-preservation
description: Isolate GoodJob queues with explicit thread caps, concurrency controls, and automatic finished-job pruning.
---
# Queue Isolation, Concurrency Keys & Table Bloat Prevention

## Operational Guidance
- Split dedicated worker processes by queue string (--queues='urgent,mailers:4' vs --queues='-urgent,mailers:2') and use GoodJob::ActiveJobExtensions::Concurrency to prevent duplicate per-account sync jobs.
- Enable cleanup_preserved_jobs_before_seconds_ago (e.g., 7-14 days) with cleanup_interval_jobs/seconds and aggressive PostgreSQL autovacuum tuning on good_jobs to keep queue polling index-only and fast.
