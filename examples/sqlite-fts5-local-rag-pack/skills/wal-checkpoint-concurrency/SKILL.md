---
name: wal-checkpoint-concurrency
description: Configure SQLite WAL mode, busy timeouts, and verified checkpoint bounds so concurrent local RAG readers and indexers avoid SQLITE_BUSY and runaway WAL files.
---

# WAL Checkpoint and Concurrency Hygiene

## When to apply
Any local-first RAG or agent knowledge store where a background indexer writes while one or more MCP/CLI reader processes query SQLite concurrently.

## Required connection pragmas
Apply on every connection immediately after opening the database:
```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA wal_autocheckpoint = 1000;
PRAGMA foreign_keys = ON;
```

## Operational rules
1. **Keep read transactions short.** A long-lived open cursor or forgotten `BEGIN` pins the WAL snapshot, preventing checkpoints from recycling pages and causing the `-wal` file to grow without bound.
2. **Use one writer queue or process.** WAL allows unlimited concurrent readers alongside a single writer. Serialize writes explicitly rather than relying solely on `busy_timeout` under bursty ingestion.
3. **Verify `PRAGMA wal_checkpoint(TRUNCATE)` result before copying or hashing.** That statement returns `(busy, log, checkpointed)`. Treat the DB as clean for backup/hashing **only** when `busy == 0` and `checkpointed == log` (or after closing all connections cleanly).
4. **Never hash or copy only the `.db` file while dirty.** If another reader blocks truncation (`busy != 0`), use the SQLite Online Backup API instead of copying raw files.
5. **Cross-platform file locks.** On Windows, antivirus scanners and unclosed handles hold files open longer; close prepared statements and database connections in `finally` blocks before temp-dir cleanup.

## Verification checks
- Open one reader executing `SELECT` loops while a writer commits 200 small batches; assert zero `SQLITE_BUSY` errors.
- Check `PRAGMA wal_checkpoint(TRUNCATE);` returns `busy = 0` and `checkpointed = log` after readers close.
- Assert `PRAGMA integrity_check;` returns `ok` after copying the checkpointed DB.
