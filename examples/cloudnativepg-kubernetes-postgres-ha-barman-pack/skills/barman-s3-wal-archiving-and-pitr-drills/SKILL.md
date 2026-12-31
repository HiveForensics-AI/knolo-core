---
name: barman-s3-wal-archiving-and-pitr-drills
description: Stream continuous WAL archives and base backups to S3 via Barman Cloud plugin and verify PITR recovery.
---
# Barman S3 WAL Archiving, VolumeSnapshots & PITR Verification

## Operational Guidance
- Configure continuous WAL archiving with zstd compression and scheduled VolumeSnapshot or Barman base backups to S3 with explicit retentionPolicy (e.g., 30d), alerting on cnpg_pg_stat_archiver_failed_count.
- Automate periodic bootstrap.recovery drills into an isolated staging namespace targeting a specific recoveryTarget.targetTime to verify WAL chain continuity end to end.
