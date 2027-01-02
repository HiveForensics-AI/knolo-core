---
name: mysql-innodb-gap-locks-deadlocks
description: Minimizing InnoDBGapLock contention, choosing READ COMMITTED vs REPEATABLE READ, and ordering multi-row locks consistently.
---

# MySQL InnoDBGapLock, Isolation Levels & Deadlock Mitigation

## Lock Contention & Deadlock Prevention
- Under default `REPEATABLE READ`, InnoDB places next-key and InnoDBGapLock ranges on scanned index intervals (and full-table scans when a WHERE predicate lacks an index), frequently causing concurrent INSERT/UPDATE deadlocks.
- Ensure every UPDATE/DELETE targets an indexed key, acquire locks on multiple rows in a consistent deterministic primary-key order, and evaluate `READ COMMITTED` (with `binlog_format=ROW`) for high-concurrency OLTP tables where gap locking is unnecessary.
- Always wrap transactional callers with bounded retry-with-jitter on error `1213` (ER_LOCK_DEADLOCK) and inspect `SHOW ENGINE INNODB STATUS`.
