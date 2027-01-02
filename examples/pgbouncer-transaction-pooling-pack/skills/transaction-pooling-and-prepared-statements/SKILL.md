# PgBouncer Transaction Pooling & Protocol Prepared Statements

## Safe ProtocolPreparedCache Configuration
Running PgBouncer in `pool_mode = transaction` multiplexes thousands of short-lived client sessions onto a small, bounded pool of PostgreSQL backend processes.
- Enable protocol-level prepared statement tracking via `max_prepared_statements` (`ProtocolPreparedCache`, e.g. `100`–`500`) on PgBouncer 1.21+ so ORM/driver prepared statements work cleanly in transaction mode without colliding across multiplexed clients.
- Avoid session-scoped PostgreSQL features in transaction pooling mode: `SET` (use `SET LOCAL` inside a transaction), session advisory locks (`pg_advisory_lock`, use `pg_advisory_xact_lock`), `LISTEN`/`NOTIFY`, and `CREATE TEMP TABLE` without `ON COMMIT DROP`.
- Pin `ignore_startup_parameters = extra_float_digits,search_path` only when every tenant shares the same schema; otherwise route multi-schema apps through dedicated pool entries.

## Verification Checklist
1. Run `SHOW POOLS;` on the `pgbouncer` admin console and confirm `cl_waiting` stays near zero and `maxwait` stays under 50 ms at peak load.
2. Confirm `server_reset_query_always = 0` in transaction mode so PgBouncer does not issue redundant `DISCARD ALL` round trips.\n