---
name: sqlite-wal-busy-timeout-immediate
description: Eliminating SQLITE_BUSY deadlocks with journal_mode=WAL, busy_timeout, and BeginImmediateLock for write transactions.
---

# SQLite WAL Mode, busy_timeout & BeginImmediateLock Write Transactions

## Concurrency Without SQLITE_BUSY Deadlocks
- Enable `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;` on every connection so readers do not block writers and writers serialize cleanly.
- Start write transactions with `BEGIN IMMEDIATE` (BeginImmediateLock) instead of `BEGIN DEFERRED`: upgrading a deferred read transaction to a write lock under contention immediately fails with `SQLITE_BUSY` bypassing `busy_timeout`.
