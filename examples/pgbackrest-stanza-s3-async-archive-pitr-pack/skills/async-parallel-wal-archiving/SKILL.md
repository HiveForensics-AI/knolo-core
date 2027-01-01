---
name: async-parallel-wal-archiving
description: Prevent pg_wal disk-full outages on high-write PostgreSQL primaries.
---
# Asynchronous Parallel WAL Archiving & Spool Bounds

## Operational Guidance
- Enable archive-async=y, process-max=4, and bounded spool-path with archive-push-queue-max in pgbackrest.conf so WAL compression and S3 uploads run in parallel without blocking PostgreSQL archiver.
- Set archive_command = 'pgbackrest --stanza=main archive-push %p' and verify zero archive failures via pg_stat_archiver and pgbackrest check.
