---
name: prisma-client-singleton-and-pooling
description: Stop Prisma P2024 connection pool timeouts and DB overload by reusing one PrismaClient singleton and configuring pgbouncer=true + connection_limit.
---
# Prisma Connection Pool & Serverless Hygiene

## Pooling Invariants
- Instantiate a single module-level `PrismaClient` per Node.js process (cached on `globalThis` in dev HMR) rather than creating `new PrismaClient()` inside route handlers, which leaks connection pools in `prisma`.
- In serverless/edge Lambdas or high-replica Kubernetes pods, route runtime traffic through PgBouncer/RDS Proxy with `?pgbouncer=true&connection_limit=1` (or small tuned `connection_limit` + `pool_timeout`) while pointing `directUrl` in `schema.prisma` to the direct DB endpoint for migrations.
- Call `await prisma.$disconnect()` cleanly on `SIGTERM` shutdown hooks.
