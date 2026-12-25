---
name: lock-levels-and-queue-amplification
description: Choose the weakest PostgreSQL table lock for a migration, cap lock waits with lock_timeout, and retry instead of queueing behind live traffic.
---

# lock-levels-and-queue-amplification

Most migration outages are not slow DDL. They are fast DDL that waits for a
lock, and while it waits every new query on the table queues behind it.
Read this before writing or reviewing any `ALTER TABLE`, `CREATE INDEX`,
`CREATE TRIGGER`, `DROP`, `TRUNCATE`, `VACUUM FULL`, or `CLUSTER` that will run
against a table serving production traffic. Applies to PostgreSQL 12 through 17.

## Table lock modes that matter for migrations

PostgreSQL has eight table-level lock modes. Six of them decide whether a
migration is safe:

| Mode                     | Typical holder                                                                                                                | Blocks                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `ACCESS SHARE`           | plain `SELECT`                                                                                                                | only `ACCESS EXCLUSIVE`                         |
| `ROW EXCLUSIVE`          | `INSERT`, `UPDATE`, `DELETE`, `MERGE`                                                                                         | `SHARE` and stronger                            |
| `SHARE UPDATE EXCLUSIVE` | `VACUUM`, `ANALYZE`, `CREATE INDEX CONCURRENTLY`, `VALIDATE CONSTRAINT`, `ALTER TABLE ... SET (fillfactor = ...)`             | itself, `SHARE`, and stronger; not reads/writes |
| `SHARE`                  | plain `CREATE INDEX`                                                                                                          | all writes (`ROW EXCLUSIVE`); reads continue    |
| `SHARE ROW EXCLUSIVE`    | `CREATE TRIGGER`, `ADD FOREIGN KEY` (on both tables)                                                                          | all writes and itself; reads continue           |
| `ACCESS EXCLUSIVE`       | most `ALTER TABLE` forms, `DROP TABLE`, `TRUNCATE`, `VACUUM FULL`, `CLUSTER`, `REFRESH MATERIALIZED VIEW`, plain `DROP INDEX` | everything, including `SELECT`                  |

The two modes not listed, `ROW SHARE` (`SELECT ... FOR UPDATE`) and
`EXCLUSIVE` (`REFRESH MATERIALIZED VIEW CONCURRENTLY`), rarely appear in schema
migrations. Locks are held until the transaction ends, not until the
statement ends. A migration framework that wraps five statements in one
transaction holds the strongest of those locks for the whole transaction.

## Lock queue amplification

Lock requests on a table wait in a queue. A new request that conflicts with a
request already waiting in that queue also waits, even if it does not
conflict with any lock that is currently granted. That is the outage:

1. A reporting `SELECT` has held `ACCESS SHARE` on `orders` for 40 seconds.
2. A migration runs `ALTER TABLE orders ADD COLUMN note text;` and requests
   `ACCESS EXCLUSIVE`. It conflicts with the running `SELECT`, so it waits.
3. Every new `SELECT`, `INSERT`, and `UPDATE` on `orders` conflicts with the
   waiting `ACCESS EXCLUSIVE` request and queues behind it.
4. The connection pool fills, the application times out, and the `ALTER`
   itself would only have taken a millisecond.

A statement that is metadata-only and instant can still cause a full outage.
The fix is to bound how long it may wait, not to make the DDL faster.

## Rule: always set lock_timeout for DDL

Set `lock_timeout` in the same transaction as the DDL. It cancels any
statement that waits longer than the limit for a lock, which removes the
migration from the queue and releases everyone behind it.

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE orders ADD COLUMN note text;
COMMIT;
```

- `lock_timeout` limits time spent waiting for any single lock. Pick a value
  smaller than the latency your clients tolerate: 1 to 5 seconds is typical.
- `statement_timeout` limits total statement time, including the work done
  after the lock is granted. It protects you from a DDL that turns out to
  rewrite or scan the table.
- `SET LOCAL` scopes both to the current transaction, so the setting cannot
  leak into pooled connections.
- `idle_in_transaction_session_timeout` ends sessions that sit idle inside an
  open transaction and pin locks; set it at the role or database level.
- PostgreSQL 17 adds `transaction_timeout`, which bounds the whole
  transaction.

## Retry with backoff

A lock timeout is an expected outcome, not a failure. Retry the whole
transaction with jittered exponential backoff and a bounded attempt count:

```sql
-- One attempt. The migration runner repeats it on SQLSTATE 55P03.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders ADD COLUMN note text;
COMMIT;
```

A lock timeout raises `SQLSTATE 55P03` (`lock_not_available`) with the
message `canceling statement due to lock timeout`. A runner loop should:

1. Catch only `55P03`; any other error stops the migration.
2. Roll back, sleep `base * 2^attempt` plus random jitter (for example
   0.5 s, 1 s, 2 s, 4 s), and retry the whole transaction.
3. Give up after a fixed number of attempts and alert, instead of waiting
   forever. Repeated timeouts mean a long transaction is holding the table;
   find it with the queries below before retrying again.

Keep each retried transaction to one lock-taking statement where possible, so
a retry never holds a strong lock while waiting for the next one.

## Inspect who blocks whom

Find sessions waiting on locks and the process ids blocking them:

```sql
SELECT a.pid,
       pg_blocking_pids(a.pid) AS blocked_by,
       a.state,
       a.wait_event_type,
       now() - a.xact_start AS xact_age,
       left(a.query, 80) AS query
FROM pg_stat_activity AS a
WHERE a.datname = current_database()
  AND cardinality(pg_blocking_pids(a.pid)) > 0
ORDER BY xact_age DESC;
```

List every lock on one table, granted holders first, waiters in queue order:

```sql
SELECT l.pid,
       l.mode,
       l.granted,
       l.waitstart,
       a.state,
       now() - a.xact_start AS xact_age,
       left(a.query, 80) AS query
FROM pg_locks AS l
JOIN pg_stat_activity AS a USING (pid)
WHERE l.locktype = 'relation'
  AND l.relation = 'public.orders'::regclass
ORDER BY l.granted DESC, l.waitstart NULLS FIRST;
```

`pg_locks.waitstart` exists from PostgreSQL 14; drop that column on 12 and 13.
Before running DDL, check for long transactions that would block it:

```sql
SELECT pid, state, now() - xact_start AS xact_age, left(query, 80) AS query
FROM pg_stat_activity
WHERE xact_start < now() - interval '1 minute'
ORDER BY xact_start;
```

`pg_cancel_backend(pid)` cancels a query; `pg_terminate_backend(pid)` ends
the session. Only use them on sessions you own or are authorized to stop.

## Review checklist

1. Name the lock each statement takes. If it is `ACCESS EXCLUSIVE`, `SHARE`,
   or `SHARE ROW EXCLUSIVE` on a hot table, the statement needs
   `lock_timeout` and a retry loop.
2. One strong lock per transaction. Do not combine a table rewrite, an index
   build, and a data backfill in one migration transaction.
3. Run DDL when no long-running transaction touches the table.
4. Prefer the concurrent or `NOT VALID` variant documented in the sibling
   skills `concurrent-indexes-and-constraints` and
   `partitioning-and-fk-lock-hazards`.

## Citing this skill

When an answer relies on this guidance, cite the pinned pack and the `qr_`
receipt id returned by the query. A receipt is an integrity check. It does
not mean a claim is proven: rehearse every migration against a
production-sized copy and read the PostgreSQL documentation for your exact
server version.
