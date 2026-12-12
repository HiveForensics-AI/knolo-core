---
name: concurrent-indexes-and-constraints
description: Build and drop PostgreSQL indexes concurrently, clean up INVALID indexes, and add CHECK, UNIQUE, and PRIMARY KEY constraints without long write-blocking locks.
---

# concurrent-indexes-and-constraints

Plain `CREATE INDEX` takes a `SHARE` lock and blocks every `INSERT`,
`UPDATE`, and `DELETE` on the table for the whole build. Plain
`ALTER TABLE ... ADD CONSTRAINT` validates every existing row while holding a
strong lock. On a large table both are outages. Use the concurrent and
`NOT VALID` forms below. Applies to PostgreSQL 12 through 17.

## CREATE INDEX CONCURRENTLY

```sql
SET lock_timeout = '2s';
CREATE INDEX CONCURRENTLY IF NOT EXISTS orders_customer_id_idx
    ON orders (customer_id);
```

How it works and what it costs:

- Takes `SHARE UPDATE EXCLUSIVE`, so reads and writes continue. It still
  conflicts with `VACUUM`, `ANALYZE`, other concurrent index builds on the
  same table, and any `ACCESS EXCLUSIVE` DDL.
- Cannot run inside a transaction block. Most migration frameworks wrap each
  migration in a transaction; mark this migration as non-transactional and
  keep it to one statement.
- Builds in phases: it registers the index, scans the table once, then scans
  again to add rows written during the first scan. Between phases it waits
  for every transaction that could see the table in its old state. One
  long-running transaction anywhere in the database can stall it, so check
  `pg_stat_activity` first.
- Uses more total work and I/O than a plain build. Watch replication lag on
  large tables.

## INVALID index cleanup

If a concurrent build fails (deadlock, unique violation, cancel, lock
timeout, statement timeout), PostgreSQL leaves the index behind marked
`INVALID`. The planner ignores it, but every write still maintains it.
`IF NOT EXISTS` will happily skip over an invalid index on retry, so always
check:

```sql
SELECT i.indexrelid::regclass AS index_name,
       i.indrelid::regclass AS table_name
FROM pg_index AS i
WHERE NOT i.indisvalid;
```

Recover with one of:

```sql
DROP INDEX CONCURRENTLY IF EXISTS orders_customer_id_idx;
-- then run CREATE INDEX CONCURRENTLY again

REINDEX INDEX CONCURRENTLY orders_customer_id_idx;
-- PostgreSQL 12+: rebuilds in place without blocking writes
```

Uniqueness is enforced against concurrent writes from the second phase of a
unique concurrent build, so other sessions can see unique violations even if
the build later fails. A failed unique build can leave an `INVALID` unique
index that keeps doing so. Drop it before fixing the duplicate data and
retrying.

## DROP INDEX CONCURRENTLY

Plain `DROP INDEX` takes `ACCESS EXCLUSIVE` on the table. Use:

```sql
SET lock_timeout = '2s';
DROP INDEX CONCURRENTLY IF EXISTS orders_legacy_status_idx;
```

Limits: not inside a transaction block, one index per statement, no
`CASCADE`, and it cannot drop an index that backs a `PRIMARY KEY` or
`UNIQUE` constraint (drop the constraint instead, which needs a short
`ACCESS EXCLUSIVE` lock).

## Partitioned tables

`CREATE INDEX CONCURRENTLY` is not supported on a partitioned parent in
PostgreSQL 12 through 17. Build it per partition and attach:

```sql
CREATE INDEX IF NOT EXISTS events_created_at_idx ON ONLY events (created_at);
-- the parent index starts INVALID; no partition is scanned

CREATE INDEX CONCURRENTLY events_2026_12_created_at_idx
    ON events_2026_12 (created_at);
ALTER INDEX events_created_at_idx
    ATTACH PARTITION events_2026_12_created_at_idx;
-- repeat for each partition; the parent index becomes valid when all are attached
```

## CHECK constraints: NOT VALID, then VALIDATE

```sql
-- Step 1: short ACCESS EXCLUSIVE lock, no scan; new and updated rows are checked.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders
    ADD CONSTRAINT orders_amount_nonnegative
    CHECK (amount_cents >= 0) NOT VALID;
COMMIT;

-- Step 2: full scan under SHARE UPDATE EXCLUSIVE; reads and writes continue.
ALTER TABLE orders VALIDATE CONSTRAINT orders_amount_nonnegative;
```

`NOT VALID` skips only the check of existing rows. Fix or delete violating
rows before step 2, or validation fails and you are back where you started.
Run step 2 as its own transaction so its long scan never holds the step 1
lock.

## UNIQUE and PRIMARY KEY from an existing index

`ADD CONSTRAINT ... UNIQUE (col)` builds its index under a strong lock. Build
the index concurrently first, then promote it:

```sql
CREATE UNIQUE INDEX CONCURRENTLY orders_external_ref_key_idx
    ON orders (external_ref);

BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders
    ADD CONSTRAINT orders_external_ref_key
    UNIQUE USING INDEX orders_external_ref_key_idx;
COMMIT;
```

The same pattern adds a primary key:

```sql
ALTER TABLE orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY USING INDEX orders_id_key_idx;
```

Rules for `USING INDEX`:

- The index must be unique, valid, non-partial, have no expression columns,
  and use default sort order. It is renamed to the constraint name.
- `PRIMARY KEY USING INDEX` marks the key columns `NOT NULL`. If a column is
  still nullable, PostgreSQL must prove no `NULL` exists. Make the column
  `NOT NULL` first with the `CHECK (col IS NOT NULL)` pattern from the
  `safe-column-and-type-changes` skill, so the promotion is metadata-only.
- The `ALTER TABLE` still takes `ACCESS EXCLUSIVE` briefly, so wrap it in
  `lock_timeout` and retry.

## Review checklist

1. Every `CREATE INDEX` and `DROP INDEX` on a populated table uses
   `CONCURRENTLY` and runs outside a transaction block.
2. After every concurrent build, query `pg_index` for `NOT indisvalid`.
3. Every new `CHECK` or `FOREIGN KEY` on a populated table is added
   `NOT VALID` and validated in a separate transaction.
4. Every new `UNIQUE` or `PRIMARY KEY` on a populated table is promoted from
   a concurrently built unique index.

## Citing this skill

When an answer relies on this guidance, cite the pinned pack and the `qr_`
receipt id returned by the query. A receipt is an integrity check. It does
not mean a claim is proven: rehearse every migration against a
production-sized copy and read the PostgreSQL documentation for your exact
server version.
