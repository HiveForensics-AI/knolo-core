---
name: partitioning-and-fk-lock-hazards
description: Add PostgreSQL foreign keys NOT VALID with lock_timeout, attach partitions without a scan under ACCESS EXCLUSIVE, and detach partitions concurrently with a FINALIZE recovery path.
---

# partitioning-and-fk-lock-hazards

Foreign keys and partition maintenance lock more than one table at a time.
A migration that looks like it touches one small table can block writes to a
large, hot one. Applies to PostgreSQL 12 through 17 unless a version is named.

## Foreign keys lock both tables

`ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` takes `SHARE ROW EXCLUSIVE`
on the referencing (child) table and on the referenced (parent) table.
`SHARE ROW EXCLUSIVE` conflicts with `ROW EXCLUSIVE`, so while the statement
holds or waits for those locks, every `INSERT`, `UPDATE`, and `DELETE` on both
tables waits. Without `NOT VALID`, the statement also checks every existing
child row while holding the locks.

That makes `lock_timeout` mandatory. The parent is usually the busiest table
in the schema (`users`, `accounts`, `tenants`), and a waiting
`SHARE ROW EXCLUSIVE` request on it queues every write to it.

```sql
-- 0. Index the referencing column first, concurrently. Without it, every
--    DELETE or key UPDATE on the parent scans the child table.
CREATE INDEX CONCURRENTLY IF NOT EXISTS orders_customer_id_idx
    ON orders (customer_id);

-- 1. Add the constraint without checking existing rows. Short locks on both tables.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders
    ADD CONSTRAINT orders_customer_id_fkey
    FOREIGN KEY (customer_id) REFERENCES customers (id)
    NOT VALID;
COMMIT;

-- 2. Check existing rows. SHARE UPDATE EXCLUSIVE on orders and ROW SHARE on
--    customers: reads and writes on both tables continue.
ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_id_fkey;
```

After step 1 the constraint is enforced for new and updated rows. Find and
fix orphan rows before step 2:

```sql
SELECT o.id
FROM orders AS o
LEFT JOIN customers AS c ON c.id = o.customer_id
WHERE o.customer_id IS NOT NULL
  AND c.id IS NULL
LIMIT 100;
```

Partitioned referencing tables: PostgreSQL 12 through 17 reject `NOT VALID`
foreign keys on a partitioned table. Add and validate a `NOT VALID` foreign
key on each partition, or schedule the parent-level constraint in a
low-traffic window with `lock_timeout`, and rehearse on a staging copy to
measure how long the locks are held.

## ATTACH PARTITION without a scan under ACCESS EXCLUSIVE

`ALTER TABLE parent ATTACH PARTITION child FOR VALUES ...` takes
`SHARE UPDATE EXCLUSIVE` on the parent (PostgreSQL 12+) and
`ACCESS EXCLUSIVE` on the table being attached. It then scans the child to
prove every row fits the partition bounds, while holding that lock. Skip the
scan by proving the bounds in advance with a validated `CHECK` constraint:

```sql
-- 1. Instant: add the bound check without scanning.
ALTER TABLE events_2027_01
    ADD CONSTRAINT events_2027_01_bounds
    CHECK (created_at IS NOT NULL
           AND created_at >= TIMESTAMPTZ '2027-01-01 00:00+00'
           AND created_at <  TIMESTAMPTZ '2027-02-01 00:00+00')
    NOT VALID;

-- 2. Scan under SHARE UPDATE EXCLUSIVE; the table stays writable.
ALTER TABLE events_2027_01 VALIDATE CONSTRAINT events_2027_01_bounds;

-- 3. Attach. PostgreSQL sees the valid CHECK implies the partition
--    constraint and does not scan.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE events
    ATTACH PARTITION events_2027_01
    FOR VALUES FROM ('2027-01-01 00:00+00') TO ('2027-02-01 00:00+00');
COMMIT;

-- 4. The CHECK is now redundant.
ALTER TABLE events_2027_01 DROP CONSTRAINT events_2027_01_bounds;
```

Before attaching, also:

- Create every index that exists on the parent on the child first, with
  `CREATE INDEX CONCURRENTLY`. `ATTACH` adopts a matching index; a missing
  one is built during the `ATTACH`, under the lock.
- Check for a `DEFAULT` partition. If one exists, `ATTACH` scans it to prove
  none of its rows belong in the new range, under a strong lock on the
  default partition. Give the default partition a validated `CHECK` that
  excludes the new range, or avoid default partitions on hot tables.
- Match column types, collations, and `NOT NULL` settings to the parent
  exactly.

Creating a new empty partition directly with
`CREATE TABLE ... PARTITION OF events FOR VALUES ...` takes
`ACCESS EXCLUSIVE` on the parent. Pre-create future partitions in a quiet
window, or create them standalone and attach them as above.

## DETACH PARTITION CONCURRENTLY (PostgreSQL 14+)

Plain `DETACH PARTITION` and `DROP TABLE` on a partition take
`ACCESS EXCLUSIVE` on the parent, which blocks every query on the
partitioned table. Detach concurrently, then drop the standalone table:

```sql
SET lock_timeout = '2s';
ALTER TABLE events DETACH PARTITION events_2025_01 CONCURRENTLY;
DROP TABLE events_2025_01;
```

How it behaves:

- Runs as two transactions and cannot run inside a transaction block.
- Takes `SHARE UPDATE EXCLUSIVE` on the parent, so reads and writes on other
  partitions continue. It waits for every transaction that uses the
  partitioned table to finish between its two steps.
- Not allowed when the partitioned table has a `DEFAULT` partition.
- Adds a `CHECK` constraint to the detached table that duplicates its old
  partition constraint.

If the command is cancelled or the session dies between the two steps, the
partition stays in a pending-detach state. Find and finish it:

```sql
SELECT inhrelid::regclass AS partition, inhparent::regclass AS parent
FROM pg_inherits
WHERE inhdetachpending;

ALTER TABLE events DETACH PARTITION events_2025_01 FINALIZE;
```

Finalize a pending detach before running any other partition maintenance on
that parent, and add the `pg_inherits` query to your migration health checks.

## Review checklist

1. Every new foreign key on populated tables is `NOT VALID`, wrapped in
   `lock_timeout`, and validated in a separate statement.
2. The referencing column has an index before the foreign key is added.
3. Every `ATTACH PARTITION` is preceded by a validated bound `CHECK` and the
   parent's indexes built concurrently on the child.
4. Old partitions are removed with `DETACH ... CONCURRENTLY`, and runbooks
   include the `pg_inherits.inhdetachpending` query and `FINALIZE`.

## Citing this skill

When an answer relies on this guidance, cite the pinned pack and the `qr_`
receipt id returned by the query. A receipt is an integrity check. It does
not mean a claim is proven: rehearse every migration against a
production-sized copy and read the PostgreSQL documentation for your exact
server version.
