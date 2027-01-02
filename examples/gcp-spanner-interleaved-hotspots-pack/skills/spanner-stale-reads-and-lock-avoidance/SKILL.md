---
name: spanner-stale-reads-and-lock-avoidance
description: Eliminate lock contention and multi-region leader hops in Cloud Spanner using read-only transactions, 15s bounded staleness, and parameterized SQL.
---
# Read-Only Transactions & Stale-Read Optimization

## Concurrency & Latency
- Never run pure `SELECT` workloads inside a `ReadWriteTransaction` (which acquires shared locks and blocks writers); always use a lock-free `ReadOnlyTransaction` or `SingleUse` read.
- For multi-region deployments where 10–15 seconds of read lag is acceptable, use **bounded staleness** (`ExactStaleness(15s)` / `MaxStaleness(15s)`) so local read-only replicas answer queries without a round-trip to the Paxos leader region.
- Always bind SQL query parameters (`@userId`) so Spanner reuses compiled query execution plans and avoid `FORCE_INDEX` hints unless verified against production stats.
