---
name: persisted-operations-and-statement-timeout
description: Protect PostgreSQL from adversarial nested GraphQL queries with allowlisted persisted operations and query timeouts.
---
# Persisted Operations, Depth Limits & Statement Timeouts

## DoS & Complexity Guardrails
- Enforce persisted operations allowlists (or strict query depth + `first`/`last` connection page size caps) and disable GraphQL introspection in production.
- Set a tight `statement_timeout` (e.g. 5s) on the API database role so expensive ad-hoc filter combinations abort before saturating PostgreSQL CPUs.
