---
name: pgbackrest-async-wal-archive-and-spool
description: Keep high-write PostgreSQL primaries from stalling pg_wal by enabling pgBackRest archive-async, zstd compression, and queue safety caps.
---
# pgBackRest Parallel WAL Archiving

## Archiving Standards
- Enable `archive-async=y`, `process-max=4`, and `compress-type=zst` (`compress-level=3`) in `pgbackrest` so WAL archiving keeps pace with bursty PostgreSQL checkpoints and bulk loads.
- Configure `archive-push-queue-max` (e.g. `50GiB`) paired with immediate alerting on `pg_stat_archiver.failed_count` so an extended S3 outage triggers paging well before `pg_wal` fills the root/WAL disk.
- Configure `backup-standby=y` on HA clusters to offload heavy full/diff backup reads from the primary onto a hot standby while still fetching final checkpoint metadata from the primary.
