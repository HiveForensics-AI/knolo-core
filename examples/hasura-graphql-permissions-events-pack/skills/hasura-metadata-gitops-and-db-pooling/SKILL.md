---
name: hasura-metadata-gitops-and-db-pooling
description: Manage Hasura schema/metadata cleanly via Git CI and prevent DB exhaustion with bounded pool_settings and read replicas.
---
# Metadata GitOps & Database Scaling

## Operations
- Track all migrations and metadata in Git using `hasura metadata export` / `hasura metadata apply --disallow-inconsistent-metadata` in CI rather than editing the production console directly.
- Tune `pool_settings` (`max_connections`, `idle_timeout`, `retries`) per Hasura replica so `replicas * max_connections` stays safely below PostgreSQL / PgBouncer `max_client_conn`.
- Attach read replicas in Hasura source config so heavy read-only GraphQL queries route off the write primary automatically.
