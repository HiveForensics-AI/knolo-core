---
name: sql-keyset-pagination-nplus1
description: Replacing deep OFFSET pagination with deterministic KeysetPagination and eliminating ORM N+1 query cascades.
---

# SQL KeysetPagination, Batch Loading & Avoiding OFFSET Scans

## O(1) Cursor Paging & Query Batching
- Replace `OFFSET N LIMIT K` on large tables with KeysetPagination (`WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT K`) backed by a matching composite index so page 5,000 is as fast as page 1 and immune to row drift.
- Eliminate ORM N+1 queries by eager-loading relations via IN/ANY batch queries or JOINs, and enforce per-request query-count assertions in integration tests.
