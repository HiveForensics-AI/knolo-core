---
name: drizzle-transactions-and-pool-cleanup
description: Eliminate silent non-transactional writes in Drizzle ORM by passing tx explicitly to helper functions and tuning pg/postgres.js pool limits.
---
# Transactions & Driver Pool Management

## Concurrency & Pools
- Inside `db.transaction(async (tx) => { ... })`, pass `tx` explicitly to every repository helper—accidentally referencing the outer `db` singleton runs queries outside the transaction and breaks rollback atomicity.
- Specify explicit PostgreSQL isolation levels (`{ isolationLevel: 'serializable' }` or `.for('update')`) on financial/inventory mutations and retry serialization errors (`40001`).
- Configure explicit `max`, `idleTimeoutMillis`, and `connectionTimeoutMillis` on the underlying `pg.Pool` / `postgres` client and close it cleanly on `SIGTERM`.
