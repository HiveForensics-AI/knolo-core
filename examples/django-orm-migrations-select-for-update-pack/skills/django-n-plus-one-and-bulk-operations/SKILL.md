---
name: django-n-plus-one-and-bulk-operations
description: Keep Django endpoint latency and memory bounded using select_related, Prefetch objects, assertNumQueries, and chunked iterators.
---
# ORM Query Performance & Memory Hygiene

## Query Discipline
- Eliminate N+1 queries on list endpoints with `select_related` (ForeignKey/OneToOne) and `prefetch_related(Prefetch(...))` (reverse FK/M2M), locking query counts in unit tests via `assertNumQueries`.
- Stream large batch exports with `qs.iterator(chunk_size=1000)` or keyset pagination (`id__gt=last_id`) instead of evaluating full QuerySets into RAM.
- Batch writes with `bulk_create(..., batch_size=500)` / `bulk_update` and guard against accidental `len(qs)` when `qs.exists()` or `qs.count()` suffices.
