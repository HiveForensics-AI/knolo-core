---
name: static-indexes-and-fanout-guards
description: Prevent stale or runaway indexes from saturating CPU and Voron storage.
---
# Static Index Discipline, Auto-Index Pruning & Fanout Limits

## Operational Guidance
- Promote critical hot queries to version-controlled static indexes, prune unused auto-indexes periodically, and avoid unbounded fanout Map-Reduce expressions.
- Monitor indexing error counts and staleness metrics during rolling schema/index deployments using side-by-side index replacement.
