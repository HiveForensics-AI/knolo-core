---
name: restic-borg-retention-and-consistency
description: Keep encrypted backup repositories healthy with Grandfather-Father-Son retention, consistent DB stream backups, and lock timeout handling.
---
# Consistent Snapshots & Retention Policies

## Backup Hygiene
- Never back up live raw PostgreSQL/MySQL/SQLite data files directly without a snapshot or dump stream—pipe consistent dumps (`pg_dump | restic backup --stdin --stdin-filename app.sql`) or back up an atomic LVM/ZFS/Btrfs snapshot.
- Apply balanced Grandfather-Father-Son retention (`--keep-daily 7 --keep-weekly 4 --keep-monthly 6 --keep-yearly 2`) and pair `borg prune` with `borg compact` to actually reclaim deleted chunk space.
- Tag snapshots (`--tag prod-db --host app-01`) and check `restic unlock` only after verifying no active backup process holds the lock.
