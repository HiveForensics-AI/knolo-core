---
name: libsql-transactions-and-batch-roundtrips
description: Cut remote write latency in Turso/libSQL by batching multi-statement writes in one HTTP round trip and always using parameterized queries.
---
# Write Batching & Transaction Hygiene

## Latency & Safety
- Prefer atomic `client.batch([...], 'write')` over multi-round-trip interactive transactions when statements do not depend on intermediate application logic, eliminating extra WAN RTTs to the primary.
- Keep interactive remote transactions (`client.transaction('write')`) short and always wrap them in `try/finally` (`await tx.close()`) so abandoned transactions do not lock the primary writer.
- Always use bound parameters (`args: [...]`) and set `PRAGMA foreign_keys = ON` consistently in migration and runtime connections.
