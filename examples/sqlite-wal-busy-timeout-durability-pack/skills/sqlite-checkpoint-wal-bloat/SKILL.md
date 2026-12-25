---
name: sqlite-checkpoint-wal-bloat
description: Preventing unbounded -wal growth from long-lived read transactions and choosing synchronous=NORMAL vs FULL.
---

# SQLite WAL Checkpoint Starvation, Synchronous Modes & Integrity Checks

## Durability & WAL Hygiene
- Never hold open read transactions across network I/O or idle loops: a single lingering read snapshot blocks WAL checkpointing (`PRAGMA wal_checkpoint(TRUNCATE)`) and lets the `-wal` file grow unboundedly.
- Use `PRAGMA synchronous=NORMAL` in WAL mode for crash-safe high throughput (or `FULL` for power-loss durability of the very last commit) and run `PRAGMA optimize` before closing connections.
