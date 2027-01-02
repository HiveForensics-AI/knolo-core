---
name: expand-contract-and-batched-backfills
description: Run PostgreSQL schema changes as expand, dual-write, batched backfill, and contract phases while keeping bloat, replication lag, and the xmin horizon under control.
---

# expand-contract-and-batched-backfills

A schema change that needs both old and new application code to work at the
same time cannot be one migration. Split it into phases that are each safe to
deploy and safe to roll back. Data movement happens in small, separately
committed batches, never in one `UPDATE` over the whole table. Applies to
PostgreSQL 12 through 17.

## The phases

| Phase       | Schema change                                      | Application change                | Rollback                  |
| ----------- | -------------------------------------------------- | --------------------------------- | ------------------------- |
| 1. Expand   | add nullable column, new table, or new index       | none                              | drop the new object       |
| 2. Write    | dual-write trigger, or none if the app dual-writes | write old and new                 | stop writing new          |
| 3. Backfill | none                                               | none; a batch job copies old rows | stop the job              |
| 4. Verify   | add `CHECK ... NOT VALID`, then `VALIDATE`         | none                              | drop the constraint       |
| 5. Switch   | none                                               | read new, still write both        | read old                  |
| 6. Contract | drop old column, trigger, and index                | stop writing old                  | none; restore from backup |

Ship each phase as its own deploy. Only phase 6 is irreversible, so wait until
the new path has served production traffic for a full business cycle.

## Dual-write with a trigger

A trigger keeps the new column correct for writes from every client, including
ones you forgot about:

```sql
CREATE OR REPLACE FUNCTION orders_sync_amount_v2() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.amount_cents_v2 := NEW.amount_cents;
  RETURN NEW;
END;
$$;

BEGIN;
SET LOCAL lock_timeout = '2s';
CREATE TRIGGER orders_sync_amount_v2
  BEFORE INSERT OR UPDATE OF amount_cents ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_sync_amount_v2();
COMMIT;
```

`CREATE TRIGGER` takes `SHARE ROW EXCLUSIVE`, which blocks writes while it
waits, so it needs `lock_timeout` and a retry loop. `EXECUTE FUNCTION` is the
PostgreSQL 11+ spelling of `EXECUTE PROCEDURE`.

## Keyset-paginated batched backfill

Walk the primary key in order and commit each batch. Never use `OFFSET`: it
rescans every skipped row and gets slower with each batch.

```sql
-- $1 is the last id from the previous batch; start with 0.
-- Run each batch in its own transaction (autocommit).
WITH batch AS (
  SELECT id
  FROM orders
  WHERE id > $1
  ORDER BY id
  LIMIT 5000
),
changed AS (
  UPDATE orders AS o
  SET amount_cents_v2 = o.amount_cents
  FROM batch
  WHERE o.id = batch.id
    AND o.amount_cents_v2 IS DISTINCT FROM o.amount_cents
)
SELECT max(id) AS next_cursor FROM batch;
```

- The cursor comes from `batch`, not from the updated rows, so batches that
  need no change still advance. Stop when `next_cursor` is `NULL`.
- `IS DISTINCT FROM` makes the job idempotent: a rerun after a crash skips
  rows that are already correct and creates no new dead tuples.
- Size batches so each commits in well under a second (1,000 to 10,000 rows
  is typical). Short transactions hold row locks briefly and let `VACUUM`
  reclaim space as you go.
- Sleep between batches and slow down when replication lag rises:

```sql
SELECT application_name, replay_lag FROM pg_stat_replication;
```

## Bloat, HOT updates, and fillfactor

Each `UPDATE` writes a new row version and leaves a dead tuple. A backfill
over the whole table doubles it in the worst case.

- A HOT (heap-only tuple) update writes the new version on the same page and
  skips index maintenance. It is possible only when no indexed column changes
  and the page has free space.
- Do not index the new column until the backfill is done. An index on
  `amount_cents_v2` makes every backfill update non-HOT.
- `ALTER TABLE orders SET (fillfactor = 90);` reserves free space on pages
  written afterwards. It takes `SHARE UPDATE EXCLUSIVE` and does not rewrite
  existing pages.

Watch the table while the job runs:

```sql
SELECT relname,
       n_live_tup,
       n_dead_tup,
       n_tup_upd,
       n_tup_hot_upd,
       last_autovacuum
FROM pg_stat_user_tables
WHERE relname = 'orders';
```

If `n_dead_tup` keeps climbing between autovacuum runs, pause the job and run
`VACUUM (ANALYZE) orders;` (outside a transaction block), or lower the
table's `autovacuum_vacuum_scale_factor` for the duration.

## Keep the xmin horizon moving

`VACUUM` can only remove dead tuples older than the oldest snapshot still in
use. One long transaction anywhere in the cluster, a session left
`idle in transaction`, an abandoned replication slot, or a standby with
`hot_standby_feedback` holding an old snapshot stops cleanup for every table.
A backfill that runs while the horizon is pinned creates bloat that `VACUUM`
cannot reclaim until the holder goes away.

```sql
SELECT pid,
       state,
       now() - xact_start AS xact_age,
       age(backend_xmin) AS xmin_age,
       left(query, 60) AS query
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL
ORDER BY age(backend_xmin) DESC
LIMIT 5;

SELECT slot_name, active, xmin, catalog_xmin FROM pg_replication_slots;
SELECT gid, prepared FROM pg_prepared_xacts;
```

Never run the whole backfill inside one transaction, and never hold a
transaction open in the job runner between batches.

## Contract

After reads have moved to the new column and the old path is quiet:

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
DROP TRIGGER IF EXISTS orders_sync_amount_v2 ON orders;
ALTER TABLE orders DROP COLUMN amount_cents;
COMMIT;
```

Deploy application code that no longer references the old column before this
migration runs.

## Citing this skill

When an answer relies on this guidance, cite the pinned pack and the `qr_`
receipt id returned by the query. A receipt is an integrity check. It does
not mean a claim is proven: rehearse every migration against a
production-sized copy and read the PostgreSQL documentation for your exact
server version.
