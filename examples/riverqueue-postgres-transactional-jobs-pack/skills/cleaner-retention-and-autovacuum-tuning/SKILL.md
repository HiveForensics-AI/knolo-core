---
name: cleaner-retention-and-autovacuum-tuning
description: Configure River CompletedJobRetentionPeriod and aggressive PostgreSQL autovacuum on river_job.
---
# Completed-Job Pruning & PostgreSQL Autovacuum Tuning

## Operational Guidance
- Keep CompletedJobRetentionPeriod and CancelledJobRetentionPeriod short (24h-72h) so River's built-in job cleaner keeps river_job tables lean while preserving failed/discarded jobs longer for forensic replay.
- Tune table-level PostgreSQL autovacuum settings (autovacuum_vacuum_scale_factor = 0.01, fillfactor = 80) on river_job so high-throughput state transitions avoid index bloat and slow queue polls.
