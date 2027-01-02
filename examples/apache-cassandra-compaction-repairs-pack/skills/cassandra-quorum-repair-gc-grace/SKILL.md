---
name: cassandra-quorum-repair-gc-grace
description: Preventing zombie data resurrection by running nodetool repair within gc_grace_seconds and enforcing LOCAL_QUORUM.
---

# Cassandra LOCAL_QUORUM Consistency & Scheduled Repairs Within gc_grace_seconds

## Anti-Entropy & Consistency
- With `RF=3`, read and write at `LOCAL_QUORUM` (`R + W > RF`) for strong per-DC consistency without cross-region latency.
- Schedule automated subrange/incremental repairs (`nodetool repair` / Cassandra Reaper) to complete well inside `gc_grace_seconds` (default 10 days) so deleted data never resurrects from a lagging replica.
