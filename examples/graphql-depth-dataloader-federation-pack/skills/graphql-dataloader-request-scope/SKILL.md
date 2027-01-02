---
name: graphql-dataloader-request-scope
description: Eliminating N+1 resolver queries with per-request DataLoader instances without leaking cross-user cache entries.
---

# GraphQL Per-Request DataLoader Scoping & Relay Cursor Pagination

## Request-Scoped Batching
- Instantiate every DataLoader fresh per GraphQL request context (never share a module-global DataLoader across requests, which leaks authenticated data between users and grows memory unboundedly).
- Guarantee DataLoader batch functions return an array of identical length and key order (mapping missing IDs to `null` or `Error`), and require bounded Relay cursor pagination on every list field.
