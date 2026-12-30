---
name: storage-scaling-and-partition-retention
description: Optimize Umami PostgreSQL/ClickHouse indexes and retention windows so multi-million-pageview dashboards stay fast.
---
# Analytics Database Indexing, Partitioning & Retention Hygiene

## Operational Guidance
- Back high-traffic Umami deployments with PostgreSQL (or ClickHouse for tens of millions of monthly events) with proper time-range indexes and scheduled retention pruning so 12-month dashboard rollups finish in sub-second latency.
- Keep Redis configured for session/cache lookups on busy Umami and Plausible instances and set explicit database connection pool caps to prevent traffic spikes from exhausting backend slots.
