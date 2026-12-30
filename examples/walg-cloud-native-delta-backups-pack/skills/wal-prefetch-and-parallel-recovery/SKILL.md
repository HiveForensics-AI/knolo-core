---
name: wal-prefetch-and-parallel-recovery
description: Accelerate PITR and replica bootstrap with WAL-G wal-fetch prefetch concurrency and verify-integrity checks.
---
# Parallel WAL Prefetching & Fast Replica Recovery

## Operational Guidance
- Configure WALG_DOWNLOAD_CONCURRENCY (for example 8-16) and enable WAL prefetching during restore_command execution so PostgreSQL recovery replays gigabytes of archived WAL from S3 at line rate.
- Run wal-g wal-verify integrity timeline periodically to detect missing WAL gaps or broken timeline branches in S3 before an emergency failover depends on them.
