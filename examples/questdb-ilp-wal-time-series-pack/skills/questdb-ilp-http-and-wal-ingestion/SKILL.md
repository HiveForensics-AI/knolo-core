---
name: questdb-ilp-http-and-wal-ingestion
description: Guarantee reliable ingestion in QuestDB by using ILP over HTTP instead of fire-and-forget TCP, enabling WAL tables, and monitoring wal_tables() for suspensions.
---
# QuestDB ILP over HTTP & WAL Reliability

## Ingestion Standards
- Prefer **ILP over HTTP** (`/write` with official `Sender` auto-flush) over legacy ILP over TCP in `questdb` so clients receive synchronous HTTP error feedback, TLS/basic/token auth, and retryable backpressure.
- Create all production time-series tables as `WAL` tables with an explicit `TIMESTAMP(ts) PARTITION BY DAY` (or `HOUR`/`MONTH`) designated timestamp so concurrent writes and out-of-order (O3) merges do not block readers.
- Alert immediately on `SELECT * FROM wal_tables() WHERE suspended = true` and inspect `errorMessage` before calling `ALTER TABLE ... RESUME WAL`.
