---
name: sqlite-backups-nfs-corruption
description: Avoiding file-copy corruption with VACUUM INTO / Online Backup API and keeping SQLite off flaky network filesystems.
---

# SQLite Safe Online Backups, Local Filesystem Requirement & VACUUM INTO

## Backup & Filesystem Safety
- Never back up a live WAL-mode database with plain `cp` of only the `.db` file (missing `-wal`/`-shm` corrupts the copy); use `VACUUM INTO 'backup.db'`, the SQLite Online Backup API, or continuous WAL streaming (Litestream).
- Keep SQLite WAL files on local POSIX/NTFS filesystems with reliable shared memory and locking, never on multi-writer NFS/SMB mounts.
