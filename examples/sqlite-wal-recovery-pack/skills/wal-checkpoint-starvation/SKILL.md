---
name: wal-checkpoint-starvation
description: Diagnose and resolve SQLite WAL file unbounded growth caused by long-running read snapshots and passive checkpoint starvation.
---

# WAL Checkpoint Starvation and Truncation

## Failure mechanism

In SQLite Write-Ahead Logging (`PRAGMA journal_mode = WAL`), readers pin a read mark in the `-shm` index so they can view a consistent snapshot while writers append frames to the `-wal` file. A `PASSIVE` auto-checkpoint (default every 1,000 pages via `PRAGMA wal_autocheckpoint`) copies frames from `-wal` back to the main database file only up to the earliest active read mark.

If any connection holds an open read transaction or an unfinalized `sqlite3_stmt` (a cursor not stepped to `SQLITE_DONE` and not reset via `sqlite3_reset`), checkpoints cannot wrap `-wal` back to frame 1. Subsequent writes keep appending to `-wal` indefinitely until disk space is exhausted or read latency degrades from scanning huge WAL indexes.

## Checkpoint modes and return values

`PRAGMA wal_checkpoint(MODE)` and `sqlite3_wal_checkpoint_v2` return a three-tuple `(busy, log, checkpointed)`:

- `PASSIVE`: Never blocks readers or writers. Leaves uncheckpointed frames if any reader holds an older read mark (`checkpointed < log`).
- `FULL`: Waits (up to `busy_timeout`) for active writers to finish, then waits for readers using older snapshots so all frames can be moved back to the main database. Does not truncate the `-wal` file.
- `RESTART`: Same as `FULL`, and additionally blocks new readers briefly until the next writer restarts at frame 1 of the `-wal` file.
- `TRUNCATE`: Same as `RESTART`, and truncates the `-wal` file on disk to 0 bytes.

When `busy == 1`, a concurrent connection blocked completion. When `log == checkpointed` and `busy == 0` under `TRUNCATE`, the WAL has been fully folded and zeroed.

## Remediation checklist

1. Audit connection pools and ORM iterators for leaked read transactions or un-reset prepared statements.
2. Bound read transaction lifetimes in application middleware (for example, abort or log any read snapshot older than 5 seconds).
3. Run scheduled `PRAGMA wal_checkpoint(TRUNCATE)` during low-traffic windows, and alert when `-wal` exceeds `PRAGMA journal_size_limit` or 64 MiB.
4. Set `PRAGMA journal_size_limit = 67108864` (64 MiB) per connection so idle connections shrink oversized WAL files on checkpoint.
