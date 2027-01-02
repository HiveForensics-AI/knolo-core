---
name: occ-conflict-avoidance-and-indexes
description: Eliminate Convex OCC retry storms and full-table subscription invalidations with selective indexes.
---
# Convex OCC Write Contention, Indexes & Bounded Subscriptions

## Deterministic Reactive Queries
- Replace `.filter()` scans with `.withIndex()` queries in `convex` so reactive subscriptions only invalidate when matching index ranges change rather than on every table write.
- Avoid updating a single hot counter document inside every user mutation; shard high-frequency counters or aggregate asynchronously via scheduled internal mutations to prevent Optimistic Concurrency Control (OCC) conflicts.
