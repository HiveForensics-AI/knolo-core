---
name: rls-transaction-local-settings
description: Isolate tenant data with PostgreSQL Row-Level Security using transaction-scoped SET LOCAL role and jwt.claims.
---
# PostGraphile SET LOCAL RLS Policies & Role Switching

## Transaction-Scoped Multi-Tenancy
- Run every `postgraphile` request inside a PostgreSQL transaction using `SET LOCAL role` and `set_config('jwt.claims.user_id', ..., true)` so pooled connections never leak session claims across requests even under PgBouncer transaction pooling.
- Connect using a low-privilege authenticator role (`NOINHERIT`, `NOBYPASSRLS`) and enable `FORCE ROW LEVEL SECURITY` on all tenant tables.
