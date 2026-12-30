---
name: transaction-pooling-and-prepared-statements
description: Size PgCat pool_size, prepared_statements_cache_size, and checkout_timeout under high concurrency.
---
# Transaction-Mode Pooling, Prepared Statements & Checkout Caps

## Operational Guidance
- Keep PgCat pool_mode=transaction with prepared_statements_cache_size sized for ORM query diversity (e.g. 200-500) so modern drivers (asyncpg, pgx, psycopg3) use protocol prepared statements safely across multiplexed server connections.
- Configure bounded checkout_timeout and query_wait_timeout plus explicit per-user pool_size ceilings so one misbehaving microservice cannot starve backend slots for sibling services.
