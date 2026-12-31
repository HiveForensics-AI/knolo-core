---
name: postgres-persistence-and-auth-hardening
description: Back production Arize Phoenix with PostgreSQL, API key authentication, and scheduled trace retention pruning.
---
# PostgreSQL Persistence, API-Key Auth & Retention Policies

## Operational Guidance
- Set PHOENIX_SQL_DATABASE_URL to managed PostgreSQL (never ephemeral SQLite) and enable PHOENIX_ENABLE_AUTH=true with strong PHOENIX_SECRET and scoped API keys before exposing the collector beyond localhost.
- Configure automated trace retention policies per project so multi-megabyte embedding/context spans do not exhaust PostgreSQL disk space.
