---
name: cache-invalidation-and-outbox-races
description: Prevent stale cache resurrection under concurrent writes using versioned keys, compare-and-swap leases, or DB CDC streams.
---
# Cache-Aside Write Races, Versioned Keys & CDC Invalidation

## Consistency Guarantees
- Prefer deleting cache entries after the primary database transaction commits (or streaming binlog/WAL CDC invalidations) over overwriting cache values blindly, which risks stale-write reordering.
- For strict read-your-writes consistency, embed a monotonic entity `version` or `updated_at` token into the cache key (immutable key pattern) or validate a Compare-And-Swap (CAS) lease token on cache fill.
