---
name: postgres-nc-db-and-external-data-sources
description: Persist NocoDB metadata in PostgreSQL (NC_DB) and connect production business databases with least-privilege users.
---
# PostgreSQL Metadata Persistence & Least-Privilege External DB Users

## Operational Guidance
- Always configure NC_DB pointing at managed PostgreSQL (never local SQLite) alongside NC_REDIS_URL so multi-replica NocoDB workspaces persist views, webhooks, and permissions safely across restarts.
- When attaching an existing production PostgreSQL/MySQL database as a NocoDB external source, connect with a dedicated role scoped strictly to required schemas/tables (read-only where possible) so UI edits cannot drop core application tables.
