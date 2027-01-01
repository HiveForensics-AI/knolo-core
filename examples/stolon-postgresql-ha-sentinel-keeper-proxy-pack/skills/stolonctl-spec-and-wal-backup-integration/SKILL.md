---
name: stolonctl-spec-and-wal-backup-integration
description: Manage postgresql.conf parameters declaratively via stolonctl update and integrate WAL-G/pgBackRest.
---
# Declarative stolonctl Cluster Spec & WAL Archiving

## Operational Guidance
- Apply all pgParameters changes through stolonctl update --patch instead of editing keeper postgresql.conf files directly, which Keepers overwrite on convergence.
- Configure archive_mode=on and WAL-G/pgBackRest archive_command inside cluster spec pgParameters and verify PITR restores into a test Stolon cluster.
