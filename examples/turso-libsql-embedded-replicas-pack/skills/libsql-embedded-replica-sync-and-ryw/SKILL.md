---
name: libsql-embedded-replica-sync-and-ryw
description: Combine microsecond local reads with strong consistency in Turso/libSQL embedded replicas by understanding write-forwarding, sync(), and RYW semantics.
---
# libSQL Embedded Replicas & Read-Your-Writes

## Consistency Model
- Use `libsql` embedded replicas for read-heavy edge services: local `SELECT` queries execute in-process at microsecond latency while writes forward to the primary and sync back to the calling replica for read-your-writes consistency.
- Remember that **other** app instances see remote writes only after their next `client.sync()` (or `syncInterval`); for cross-instance immediate consistency (e.g. post-login redirect hitting a different pod), call `await client.sync()` or route critical reads directly to the primary URL.
- Never share a single local embedded replica SQLite file across multiple OS processes or containers on NFS/EFS; give each pod its own local ephemeral/SSD replica file.
