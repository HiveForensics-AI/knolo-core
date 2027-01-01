---
name: incremental-chains-and-apply-log-only
description: Merge base and incremental LSN deltas accurately without corrupting rollback segments.
---
# Incremental Backup Chains & --apply-log-only Preparation

## Operational Guidance
- Always pass --prepare --apply-log-only on the base backup and every intermediate incremental delta, omitting --apply-log-only only on the final restore preparation.
- Verify matching server major version between XtraBackup and MySQL/Percona Server because InnoDB redo-log format changes break cross-version prepares.
