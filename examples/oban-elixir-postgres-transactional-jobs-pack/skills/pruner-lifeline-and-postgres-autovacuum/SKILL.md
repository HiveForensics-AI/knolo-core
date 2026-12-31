---
name: pruner-lifeline-and-postgres-autovacuum
description: Enable Oban.Plugins.Pruner and aggressive autovacuum settings on oban_jobs to prevent PostgreSQL table bloat.
---
# Oban Pruner, Stager Tuning & PostgreSQL Bloat Prevention

## Operational Guidance
- Enable Oban.Plugins.Pruner (max_age, limit) and Oban.Plugins.Cron alongside Oban.Plugins.Reindexer so completed/discarded rows are purged continuously and btree indexes stay compact.
- Configure tighter table-level PostgreSQL autovacuum_vacuum_scale_factor (e.g., 0.02) on oban_jobs and use Oban.Notifiers.PG when running behind transaction-mode PgBouncer where LISTEN/NOTIFY is unavailable.
