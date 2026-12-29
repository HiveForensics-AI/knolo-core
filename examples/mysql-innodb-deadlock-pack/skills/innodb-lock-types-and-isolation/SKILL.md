# InnoDB Lock Modes and Isolation Level Semantics

Under MySQL's default `REPEATABLE READ` isolation level, InnoDB acquires next-key locks (record + preceding gap) on range scans and non-unique index lookups to prevent phantom rows, causing surprising deadlocks even when transactions touch disjoint rows.

## The four row-level lock structures

- Record lock (`LOCK_REC_NOT_GAP`): locks a single index record (used for exact equality matches on a `UNIQUE` or `PRIMARY` index when the row exists).
- Gap lock (`LOCK_GAP`): locks the open interval between two index records (or past the supremum pseudo-record) to prevent concurrent inserts into that gap; crucially, TWO transactions CAN hold conflicting `X` gap locks on the exact same gap simultaneously!
- Next-key lock (`LOCK_ORDINARY`): combines a record lock and the gap immediately before it.
- Insert intention lock (`LOCK_INSERT_INTENTION`): a specialized gap lock requested before `INSERT` that blocks if another transaction already holds a gap lock covering that point — this is why two transactions both holding `X` gap locks on the same missing key deadlock as soon as both try to `INSERT`!

## When `READ COMMITTED` eliminates gap-lock deadlocks

- Switching transactional workloads that do not rely on repeatable snapshot range locking to `READ COMMITTED` disables gap locking for normal `UPDATE`/`DELETE`/`SELECT ... FOR UPDATE` scans (retaining gap checks strictly for foreign-key and duplicate-key constraints) and releases non-matching rows after `WHERE` evaluation.
