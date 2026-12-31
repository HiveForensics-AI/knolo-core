---
name: built-in-pgbouncer-and-major-version-upgrades
description: Enable Zalando Operator managed PgBouncer pools and follow supervised major PostgreSQL upgrades.
---
# Managed PgBouncer Poolers & Safe Major Version Upgrades

## Operational Guidance
- Enable enableConnectionPooler: true with transaction pooling mode and explicit max_db_connections so microservice bursts never exhaust PostgreSQL backend processes.
- Test major PostgreSQL upgrades (spec.postgresql.version) on a cloned staging cluster first and verify logical/pg_upgrade readiness before toggling production CRDs.
