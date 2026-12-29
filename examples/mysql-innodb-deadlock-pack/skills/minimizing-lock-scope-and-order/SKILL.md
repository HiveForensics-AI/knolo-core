# Index Design, Canonical Lock Ordering, and Short Transactions

Most recurring InnoDB deadlocks trace directly to missing indexes, inconsistent multi-row lock acquisition orders, or long-running transactions holding locks across network I/O.

## Eliminating accidental full-table locking

- Remember that `UPDATE`, `DELETE`, and `SELECT ... FOR UPDATE` without a selective usable index scan the entire clustered index and lock EVERY row (and every gap under `REPEATABLE READ`) along the way; verify every locking DML statement with `EXPLAIN` to guarantee tight index range/ref access.
- Avoid `INSERT ... ON DUPLICATE KEY UPDATE` on tables with MULTIPLE unique keys under high concurrency; prefer explicit primary-key upserts or atomic single-unique-key updates.

## Enforcing deterministic acquisition order

- Whenever a transaction updates multiple rows (for example transferring balance between two accounts or updating batch line items), sort target primary keys in ascending order (`ORDER BY id ASC`) BEFORE issuing `SELECT ... FOR UPDATE` or `UPDATE` statements so cycles (`A -> B` vs `B -> A`) become impossible.
- Keep transactions strictly database-only: NEVER hold an open InnoDB transaction across external HTTP API calls, queue publishes, or user pauses.
