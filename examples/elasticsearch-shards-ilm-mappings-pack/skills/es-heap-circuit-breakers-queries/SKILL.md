---
name: es-heap-circuit-breakers-queries
description: Keeping JVM heap below compressed-OOPs 31 GB, replacing from+size with search_after+PIT, and tuning refresh_interval.
---

# Elasticsearch JVM Heap Cap, Circuit Breakers & Deep Pagination

## Query & Memory Stability
- Cap JVM heap at <= 50% of host RAM and strictly below ~31 GB (preserving compressed OOPs), leaving the other half for Linux OS filesystem cache backing Lucene segments.
- Replace deep `from + size` pagination with Point-in-Time (PIT) + `search_after`, use `filter` context for non-scoring clauses (cached bitsets), and raise `refresh_interval` to `30s` on write-heavy log indices.
