---
name: fdb-conflict-ranges-and-versionstamps
description: Minimize FoundationDB transaction_too_old and not_committed (1020) aborts using snapshot reads, atomic ops, and versionstamped keys.
---
# Conflict Range Hygiene & Atomic Operations

## Contention Mitigation
- Use `atomic_op` (`ADD`, `MAX`, `SET_VERSIONSTAMPED_KEY`) for counters and append-only queues so concurrent writers do not create read-conflict ranges on shared metadata.
- Apply `snapshot()` reads selectively for non-critical metadata or pre-checks, explicitly adding minimal `add_read_conflict_key` calls only for invariants that must hold serializably.
- Prefix sequential keys with hash shards or tenant IDs to avoid single-storage-server write hotspots.
