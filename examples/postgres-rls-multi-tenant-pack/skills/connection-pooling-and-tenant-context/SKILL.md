# Connection Pooling and Tenant Context Propagation

## Hazard

Multi-tenant applications pass the active tenant identifier into PostgreSQL via custom GUC parameters such as `app.tenant_id`. Using session-scoped `SET` behind a transaction-mode connection pooler (PgBouncer, Supavisor, RDS Proxy) causes cross-tenant context bleed when the backend connection is reused by a different tenant's transaction.

## Checklist

1. **Use transaction-scoped `SET LOCAL` or `set_config(..., true)`**: Always bind tenant context inside an explicit transaction block:
   ```sql
   BEGIN;
   SELECT set_config('app.tenant_id', $1, true);
   -- execute tenant queries here
   COMMIT;
   ```
   The third argument `true` makes the setting local to the current transaction, matching `SET LOCAL`.
2. **Never rely on `DISCARD ALL` in transaction pooling**: PgBouncer's `server_reset_query` only runs in `session` pooling mode. In `transaction` pooling mode, session-scoped `SET` values persist across clients until overwritten.
3. **Handle unset and empty-string settings fail-closed**: `current_setting('app.tenant_id', true)` returns `NULL` when never set in the session, and returns `''` (empty string) after `RESET`. Cast through `NULLIF` so neither `NULL` nor `''` matches any row or crashes UUID parsing:
   ```sql
   tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
   ```
4. **Guard ORM and async middleware**: With Prisma, Drizzle, node-postgres, or SQLAlchemy, wrap every request's database work in an explicit interactive transaction that runs `set_config` as its first statement on the pinned connection. Never call `set_config` on a pool-level helper outside a transaction, because the next query may acquire a different pooled connection.
5. **Reject missing tenant context in the app layer**: Validate that `tenantId` is a non-empty canonical UUID before calling `set_config`, and add an integration test asserting that a query with no `app.tenant_id` set returns zero rows.
