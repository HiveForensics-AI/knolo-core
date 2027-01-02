# Lock timeout runbook

Every DDL statement on a busy table runs inside a transaction that sets
`lock_timeout` first, for example `SET LOCAL lock_timeout = '2s'`.

A waiting `ACCESS EXCLUSIVE` request blocks every new `SELECT` that arrives
after it, because conflicting requests queue behind waiting requests. A short
`lock_timeout` turns a potential outage into a retryable error.

On `SQLSTATE 55P03` (`lock_not_available`), roll back, sleep with jittered
exponential backoff, and retry the whole transaction. Stop after a fixed
number of attempts and inspect `pg_stat_activity` with `pg_blocking_pids()`
to find the long transaction that holds the table.
