---
name: transaction-pool-sizing-and-prepared-cache
description: Absorb thousands of short-lived microservice connections without exhausting PostgreSQL backends.
---
# Transaction Pool Sizing & max_prepared_statements Tuning

## Operational Guidance
- Run PgBouncer in pool_mode = transaction with default_pool_size sized to roughly 2x–4x PostgreSQL CPU cores and max_prepared_statements >= 200 (PgBouncer 1.21+) so ORMs retain prepared statement speed safely.
- Cap reserve_pool_size and query_wait_timeout to fail fast under database overload rather than queueing connections indefinitely.
