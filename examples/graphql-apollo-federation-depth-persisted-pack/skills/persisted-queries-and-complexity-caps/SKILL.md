---
name: persisted-queries-and-complexity-caps
description: Block malicious nested alias DoS queries before resolvers execute.
---
# Persisted Query Allowlists & Depth/Cost Query Guardrails

## Operational Guidance
- Enforce persisted query safelists (or strict max depth, max alias count, and static query-cost limits) on public GraphQL gateways and disable introspection in production.
- Batch per-request downstream lookups with request-scoped DataLoader instances to eliminate N+1 database query explosions.
