---
name: busy-timeout-and-immediate-tx
description: Prevent immediate SQLITE_BUSY deadlocks when upgrading DEFERRED read transactions to write transactions under WAL concurrency.
---

# Write Lock Upgrades and `busy_timeout` Bypass

## Why `PRAGMA busy_timeout` does not save `BEGIN DEFERRED`

SQLite defaults to `BEGIN DEFERRED` when a transaction starts with plain `BEGIN`. A deferred transaction acquires a read snapshot on its first `SELECT` and only requests the single WAL writer lock when it reaches its first `INSERT`, `UPDATE`, or `DELETE`.

If another connection commits a write after the deferred transaction opened its read snapshot, upgrading that read snapshot to a write transaction cannot succeed without violating snapshot isolation. Because waiting would never make the stale snapshot writable, SQLite intentionally **bypasses `PRAGMA busy_timeout`** and immediately returns `SQLITE_BUSY` (`SQLITE_BUSY_SNAPSHOT`) even when `busy_timeout` is set to 30,000 ms.

## Rules for concurrent local-first writers

1. Start every transaction that may write with `BEGIN IMMEDIATE`. `BEGIN IMMEDIATE` acquires the WAL writer lock before establishing a snapshot, so SQLite honors `PRAGMA busy_timeout` and waits cleanly for the active writer to commit.
2. Configure `PRAGMA busy_timeout = 5000` (or higher for bursty queues) **on every new connection**. `busy_timeout` is connection-scoped and is not stored in the database header.
3. Keep write transactions short and deterministic: perform network I/O, JSON parsing, and hashing outside the transaction, then execute only bounded SQL writes inside `BEGIN IMMEDIATE ... COMMIT`.
4. Still implement bounded jittered retry on `SQLITE_BUSY` / `SQLITE_LOCKED` at the transaction boundary in case contention exceeds `busy_timeout`.
5. For single-process services with high write concurrency, funnel writes through a dedicated writer connection (or async queue) while serving reads from separate read-only connections (`SQLITE_OPEN_READONLY`).
