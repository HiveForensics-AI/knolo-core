---
name: parallel-backups-and-retention-windows
description: Configure Barman backup_method=postgres, parallel_jobs, compression, and recovery-window retention.
---
# Parallel Base Backups, Compression & Recovery-Window Retention

## Operational Guidance
- Use backup_method=postgres with backup_compression=zstd (or lz4) and explicit bandwidth_limit so scheduled base backups run cleanly without saturating primary disk I/O or cross-AZ replication links.
- Define retention_policy = RECOVERY WINDOW OF 14 DAYS (rather than short redundancy counts alone) and verify barman cron runs every minute so incoming WAL segments archive and obsolete backups expire predictably.
