---
name: crash-recovery-and-shm-hazards
description: Safe live backups, durability guarantees of synchronous modes, and filesystem hazards for SQLite WAL and SHM sidecar files.
---

# Live Backups, Durability, and WAL/SHM Sidecar Hazards

## Never file-copy an active WAL database

Copying only `app.db` with `cp`, `rsync`, or `tar` while connections are open produces a corrupt or stale backup because committed transactions may live solely in `app.db-wal` and pages can mutate mid-copy.

Use one of two transaction-consistent backup methods:

1. `VACUUM INTO '/path/to/snapshot.db'` — writes a clean, compacted, single-file snapshot with no active `-wal` dependency (requires free disk space equal to the target database size).
2. The SQLite Online Backup API (`sqlite3_backup_init` / `sqlite3_backup_step`, or `sqlite3 app.db ".backup '/path/to/snapshot.db'"`).

## Sidecar file integrity (`-wal` and `-shm`)

- **Never delete `app.db-wal` manually** to reclaim disk space; deleting an uncheckpointed `-wal` permanently destroys committed transactions and can leave B-tree indexes inconsistent with table pages.
- `app.db-shm` is a memory-mapped WAL index reconstructed automatically from `-wal` on next open, but unlinking `-shm` while another process holds the database open breaks coordination and causes severe corruption.
- **Do not run WAL mode on NFS, SMB/CIFS, or FUSE mounts** that lack coherent shared memory (`mmap`) and advisory POSIX byte-range locking across hosts. Use rollback journal mode (`DELETE` or `TRUNCATE`) or keep the database on local block storage.

## `PRAGMA synchronous` durability matrix in WAL mode

- `synchronous = NORMAL` (common default for WAL): Safe against application crashes and `SIGKILL`. Does not `fsync` the `-wal` on every commit, so a sudden OS kernel panic or power loss can roll back the most recent committed transactions, while keeping the database structurally intact.
- `synchronous = FULL`: Calls `fsync` on the `-wal` at every transaction commit. Required when committed transactions must survive sudden power loss without rollback.
- `synchronous = OFF`: Unsafe against OS crash or power loss; can corrupt the database file. Never use for durable state.
