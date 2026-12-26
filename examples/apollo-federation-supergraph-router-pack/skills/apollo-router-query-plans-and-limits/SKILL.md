---
name: apollo-router-query-plans-and-limits
description: Keep Apollo Router P99 latency predictable by enforcing persisted-query safelists, depth/alias limits, and per-subgraph timeout budgets.
---
# Router Query Plan Safety & Subgraph Resilience

## Runtime Controls
- Enable Persisted Queries (PQ safelists) or query depth/height/alias limits in Apollo Router so malicious deeply nested queries cannot trigger exponential subgraph fanout.
- Configure per-subgraph HTTP timeouts, connection pool limits, and circuit breakers (`traffic_shaping.subgraphs`) so a degraded non-critical subgraph fails partially (`null` nullable field + `errors` entry) without crashing the entire root query.
- Inspect Router query plans for high-QPS operations to eliminate unnecessary sequential waterfall hops across 3+ subgraphs.
