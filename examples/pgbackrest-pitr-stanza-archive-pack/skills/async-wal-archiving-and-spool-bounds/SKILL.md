---
name: async-wal-archiving-and-spool-bounds
description: Configure pgBackRest archive-async, process-max, and archive-push-queue-max to protect pg_wal disks.
---
# Asynchronous WAL Archiving & pg_wal Disk Protection

## Operational Guidance
- Enable archive-async=y with process-max=4 and compress-type=zst so heavy PostgreSQL checkpoint and bulk-load bursts push WAL segments in parallel to object storage without falling behind.
- Set archive-push-queue-max well below the pg_wal filesystem size and alert immediately on pg_stat_archiver.failed_count increments so an S3 outage never fills the primary WAL volume.
