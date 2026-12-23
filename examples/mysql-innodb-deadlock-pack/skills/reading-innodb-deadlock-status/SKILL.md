# Decoding `SHOW ENGINE INNODB STATUS` Deadlock Output

Every InnoDB deadlock report identifies the two competing transactions, the exact index, the lock mode held, and the lock mode waited for.

## Systematic triage fields

- Read `LATEST DETECTED DEADLOCK` (or enable `innodb_print_all_deadlocks = ON` to persist every deadlock to the MySQL error log rather than keeping only the last one).
- Note for both `(1)` and `(2)`:
  1. `HOLDS THE LOCK(S)` vs `WAITING FOR THIS LOCK TO BE GRANTED`.
  2. Index name (`PRIMARY` vs secondary index) — secondary index writes lock the secondary index entry FIRST, then lock the clustered `PRIMARY` key, which frequently inverts lock order against a transaction locking `PRIMARY` first!
  3. Lock flags: `lock_mode X locks rec but not gap` (point lock), `lock_mode X locks gap before rec` (pure gap lock), `lock_mode X` (next-key lock), and `insert intention waiting`.
- Query `performance_schema.data_locks` and `performance_schema.data_lock_waits` (MySQL 8.0+) for live lock-wait contention (`LOCK_WAIT_TIMEOUT`, error `1205`) before deadlocks occur.
