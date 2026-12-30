---
name: postgres-dsn-tuning-and-migration-safety
description: Run Ory Keto migrations explicitly via keto migrate up and tune PostgreSQL indexes for tuple lookups.
---
# Explicit Schema Migrations & PostgreSQL Tuple Indexing

## Operational Guidance
- Execute keto migrate up as a dedicated Kubernetes pre-upgrade Job rather than auto-migrating on pod startup, and keep multiple stateless Keto read pods connected to PostgreSQL via connection pooling.
- Prune obsolete relation tuples whenever domain entities are deleted so keto_relation_tuples tables stay compact and hot tuple lookup indexes fit cleanly in PostgreSQL shared_buffers.
