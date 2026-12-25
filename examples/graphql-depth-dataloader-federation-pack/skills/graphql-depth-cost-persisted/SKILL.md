---
name: graphql-depth-cost-persisted
description: Stopping DoS queries via QueryCostBudget, max depth/alias limits, disabled production introspection, and trusted persisted queries.
---

# GraphQL QueryCostBudget, Alias Caps & Persisted Operations

## Query Abuse Controls
- Enforce static validation rules before execution: cap query depth, field alias count (preventing alias batching amplification), and weighted QueryCostBudget (accounting for list pagination multipliers `first`/`limit`).
- For first-party web/mobile clients, move to allowlisted Persisted Operations (hash-only execution) in production and disable arbitrary ad-hoc queries and public introspection.
