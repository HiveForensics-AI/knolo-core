---
name: safe-column-and-type-changes
description: Tell metadata-only PostgreSQL column changes from table rewrites, add defaults and NOT NULL safely, and plan type changes such as int to bigint.
---

# safe-column-and-type-changes

Most `ALTER TABLE ... ADD COLUMN` and `ALTER COLUMN` forms (including `TYPE`, `SET DEFAULT`, and `SET NOT NULL`) take `ACCESS EXCLUSIVE` (a few exceptions such as `SET STATISTICS` take `SHARE UPDATE EXCLUSIVE`).
The question is how long it holds it: a catalog update takes milliseconds,
a full scan takes minutes, a table rewrite with index rebuilds can take hours.
Classify each statement before it ships. Applies to PostgreSQL 12 through 17.
Wrap every statement below in `SET LOCAL lock_timeout` and a retry loop (see
the `lock-levels-and-queue-amplification` skill), even the instant ones.

## ADD COLUMN with a DEFAULT

Since PostgreSQL 11, adding a column with a non-volatile default is
metadata-only. The default is stored once in the catalog
(`pg_attribute.attmissingval`) and returned for old rows without rewriting
them.

| Statement                                                     | Result                           |
| ------------------------------------------------------------- | -------------------------------- |
| `ADD COLUMN note text`                                        | metadata-only                    |
| `ADD COLUMN status text NOT NULL DEFAULT 'new'`               | metadata-only                    |
| `ADD COLUMN created_at timestamptz DEFAULT now()`             | metadata-only; one value for all |
| `ADD COLUMN token uuid DEFAULT gen_random_uuid()`             | full rewrite (volatile)          |
| `ADD COLUMN jitter float8 DEFAULT random()`                   | full rewrite (volatile)          |
| `ADD COLUMN seen_at timestamptz DEFAULT clock_timestamp()`    | full rewrite (volatile)          |
| `ADD COLUMN id2 bigint GENERATED ALWAYS AS IDENTITY`          | full rewrite (sequence per row)  |
| `ADD COLUMN total numeric GENERATED ALWAYS AS (a + b) STORED` | full rewrite (computed per row)  |

`now()` and `CURRENT_TIMESTAMP` are `STABLE`, not volatile: every existing row
gets the timestamp of the `ALTER`, which is cheap but often not what the
author meant. For a volatile value per row, use expand and backfill instead:

```sql
ALTER TABLE orders ADD COLUMN token uuid;                        -- metadata-only
ALTER TABLE orders ALTER COLUMN token SET DEFAULT gen_random_uuid(); -- new rows only
-- backfill old rows in batches (expand-contract-and-batched-backfills skill)
```

`SET DEFAULT` changes only future inserts and never rewrites.

## SET NOT NULL without a long ACCESS EXCLUSIVE scan

`ALTER COLUMN ... SET NOT NULL` scans the whole table under
`ACCESS EXCLUSIVE` to prove no row is `NULL`. Since PostgreSQL 12 it skips the
scan when a valid `CHECK` constraint already proves it. Move the scan to a
weaker lock:

```sql
-- 1. Instant: add the proof without checking old rows.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders
    ADD CONSTRAINT orders_customer_id_not_null
    CHECK (customer_id IS NOT NULL) NOT VALID;
COMMIT;

-- 2. Scan under SHARE UPDATE EXCLUSIVE; reads and writes continue.
ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_id_not_null;

-- 3. Instant: the valid CHECK proves the column has no NULLs.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders ALTER COLUMN customer_id SET NOT NULL;
ALTER TABLE orders DROP CONSTRAINT orders_customer_id_not_null;
COMMIT;
```

The `CHECK` must be exactly `col IS NOT NULL` (or imply it) and must be
validated. Backfill any `NULL` rows before step 2.

## Binary-coercible changes versus rewrites

`ALTER COLUMN ... TYPE` rewrites the table and rebuilds its indexes unless the
old and new types are binary-coercible and no new check per row is needed.

| Change                                          | Result                                        |
| ----------------------------------------------- | --------------------------------------------- |
| `varchar(n)` to `text`                          | metadata-only                                 |
| `varchar(n)` to `varchar(m)` with `m > n`       | metadata-only                                 |
| `varchar(n)` to `varchar(m)` with `m < n`       | full rewrite                                  |
| `text` to `varchar(n)`                          | full rewrite (every value checked)            |
| `numeric(p, s)` to `numeric(q, s)` with `q > p` | metadata-only (same scale)                    |
| `numeric(p, s)` to unconstrained `numeric`      | metadata-only                                 |
| `numeric(p, s)` to a different scale            | full rewrite                                  |
| `int` to `bigint`                               | full rewrite and index rebuild                |
| `timestamp` to `timestamptz`                    | rewrite, unless the session `TimeZone` is UTC |

Do not trust a table from memory for an unusual change. Prove it on a
staging copy: a rewrite assigns a new file node.

```sql
SELECT pg_relation_filenode('orders');   -- before
ALTER TABLE orders ALTER COLUMN note TYPE text;
SELECT pg_relation_filenode('orders');   -- after: same value, no rewrite
```

## int to bigint without a rewrite under lock

An `int` primary key that is close to 2,147,483,647 cannot be fixed with
`ALTER COLUMN id TYPE bigint` on a large hot table. Use expand and contract:

1. `ALTER TABLE orders ADD COLUMN id_new bigint;` (metadata-only).
2. Add a `BEFORE INSERT OR UPDATE` trigger that sets `NEW.id_new := NEW.id`.
3. Backfill `id_new` in keyset batches.
4. `CREATE UNIQUE INDEX CONCURRENTLY orders_id_new_idx ON orders (id_new);`
5. Prove `id_new` is not null with the `CHECK ... NOT VALID` pattern above.
6. In one short transaction with `lock_timeout`: drop the old primary key,
   rename columns, add `PRIMARY KEY USING INDEX orders_id_new_idx`, move the
   sequence default and `OWNED BY` to the new column, and drop the trigger.
   A `serial` sequence is `AS integer`; run
   `ALTER SEQUENCE orders_id_seq AS bigint` or it still stops at the `int`
   limit.
7. Foreign keys that reference `orders.id` need the same treatment on the
   referencing tables first; plan them in the same project.

Steps 2 to 7 are covered by the `expand-contract-and-batched-backfills` and
`concurrent-indexes-and-constraints` skills.

## Other common statements

- `DROP COLUMN` is metadata-only, but deploy application code that no longer
  reads or writes the column first. ORMs that cache column lists fail on the
  next insert otherwise.
- `RENAME COLUMN` is metadata-only but breaks every running client that uses
  the old name. Use expand and contract, or a view, instead.
- `ALTER COLUMN ... SET STATISTICS` and `SET (n_distinct = ...)` take
  `SHARE UPDATE EXCLUSIVE` and are safe.

## Citing this skill

When an answer relies on this guidance, cite the pinned pack and the `qr_`
receipt id returned by the query. A receipt is an integrity check. It does
not mean a claim is proven: rehearse every migration against a
production-sized copy and read the PostgreSQL documentation for your exact
server version.
