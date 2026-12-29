# Deadlock Retry Discipline, `NOWAIT`, and `SKIP LOCKED`

InnoDB deadlocks (`ER_LOCK_DEADLOCK`, MySQL error `1213`, SQLSTATE `40001`) are a normal concurrency signal when using optimistic/pessimistic row locking — InnoDB rolls back the smaller victim transaction automatically, and the application must handle it cleanly.

## Safe client retry protocol

- Retry ONLY the entire transaction from `BEGIN` (never just the single failing statement, because InnoDB rolled back the whole transaction!) on MySQL error `1213` (and cautiously on `1205` lock wait timeout only if idempotent).
- Cap retries (for example 3–5 attempts) with randomized exponential backoff (`10ms`–`150ms` jitter) so synchronized retrying workers do not immediately collide again.
- Ensure every side effect inside the retried unit is database-transactional (use the transactional outbox pattern for events/emails) so a rolled-back victim never leaks duplicate external side effects.

## Modern MySQL 8.0+ queue patterns

- For job-queue tables polled by concurrent workers, use `SELECT ... FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED` so workers skip locked rows instead of stalling or deadlocking on the head of the queue.
- Use `FOR UPDATE NOWAIT` when immediate contention feedback (HTTP `409 Conflict`) is preferable to waiting up to `innodb_lock_wait_timeout` (default 50 seconds).
