---
name: neon-pooler-vs-direct-and-migrations
description: Prevent connection exhaustion and migration lock errors on Neon Postgres by routing app traffic through the -pooler endpoint and migrations through the direct endpoint.
---
# Connection Pooling & Migration Endpoints

## Connectivity Standards
- Always route serverless/edge runtime traffic (Vercel/Cloudflare Workers/Lambda) through Neon's built-in **PgBouncer pooled endpoint** (`ep-...-pooler.region.aws.neon.tech`, supporting up to 10,000 concurrent connections in transaction mode) or `@neondatabase/serverless` HTTP/WebSocket driver.
- Route schema migrations (`prisma migrate deploy`, `drizzle-kit migrate`, `alembic upgrade`), `pg_dump`, and `LISTEN/NOTIFY` strictly to the **direct unpooled endpoint** (`DATABASE_URL_UNPOOLED`) because PgBouncer transaction pooling does not support session-level advisory locks or `LISTEN`.
- Disable driver-side unnamed/named prepared-statement incompatibility when required by older ORMs on pooled endpoints.
