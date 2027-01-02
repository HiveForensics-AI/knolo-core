---
name: pgbouncer-and-connection-limits
description: Prevent Postgres connection exhaustion across autoscaled dynos with PgBouncer transaction pooling.
---
# Heroku Postgres PgBouncer Transaction Pooling & SSL Verification

## Connection Pool Hygiene
- Route high-concurrency dyno fleets through Heroku Postgres connection pooling (`DATABASE_CONNECTION_POOL_URL` in transaction mode), disabling client-side named prepared statements that break across pooled backend sessions.
- Monitor `waiting` connections and `cache hit rate` via `heroku pg:diagnose` and enforce TLS with verified CA certificates rather than disabling certificate verification globally.
