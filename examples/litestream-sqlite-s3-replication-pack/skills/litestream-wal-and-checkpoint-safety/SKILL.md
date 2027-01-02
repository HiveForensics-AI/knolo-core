---
name: litestream-wal-and-checkpoint-safety
description: Keep Litestream replication healthy by running SQLite in WAL mode, setting busy_timeout, and preventing long-lived read transactions from blocking checkpoints.
---
# Litestream WAL Mode & Checkpoint Hygiene

## SQLite + Litestream Invariants
- Run SQLite with `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;` and let `litestream` own WAL checkpointing (`PRAGMA wal_autocheckpoint = 0` or default Litestream shadow-WAL control) so checkpoints never race with replication.
- Never hold open read transactions across slow network calls or background sleeps—an open read transaction pins the WAL read mark, preventing Litestream from checkpointing and causing unbounded `-wal` file growth.
- Ensure only **one** writer process/container replicates to a given S3 replica path at a time; dual active writers to the same bucket prefix corrupt the WAL generation chain.
