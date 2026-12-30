---
name: prisma-migrations-and-connection-pooling
description: Run Cal.com Prisma migrations as a pre-deploy Job and separate pooled vs direct PostgreSQL URLs.
---
# Pre-Deploy Prisma Migrations & Pooled/Direct DB URL Split

## Operational Guidance
- Configure both DATABASE_URL (PgBouncer/Supavisor transaction pooler) and DATABASE_DIRECT_URL (direct PostgreSQL for Prisma schema migrations) in production Cal.com (calcom) deployments.
- Snapshot PostgreSQL and run prisma migrate deploy in an isolated release init Job before rolling Next.js web replicas so multiple pods never race on schema locks.
