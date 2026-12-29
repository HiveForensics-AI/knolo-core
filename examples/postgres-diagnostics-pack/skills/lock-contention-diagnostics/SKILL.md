# Lock Contention Diagnostics

## Hazard

A "hung" database is usually one idle-in-transaction session holding a lock
that a queue of ordinary queries is waiting behind. Killing random waiting
queries does nothing; the blocker is the session at the head of the chain,
and it is frequently an application connection that opened a transaction and
went to sleep.

## Checklist

1. Find waiters first: `SELECT pid, wait_event_type, wait_event, state FROM pg_stat_activity WHERE wait_event_type = 'Lock'`. Then find who blocks
   them with `pg_blocking_pids(pid)` — never guess the blocker from query
   text.
2. Treat `state = 'idle in transaction'` with an old `xact_start` as the
   prime suspect. The fix is application-side (commit, rollback, or a
   `statement_timeout` / `idle_in_transaction_session_timeout` guardrail),
   not a restart.
3. Remember that DDL takes strong locks: `ALTER TABLE` needs
   `AccessExclusive`, and it queues behind every long read while every new
   query queues behind it. Set a short `lock_timeout` for migrations so a
   blocked DDL fails fast instead of freezing the table behind it.
4. Distinguish lock waits from other stalls in `wait_event`: `IO` waits mean
   storage, `LWLock` waits mean internal contention, and `ClientRead` means
   the database is waiting on the application, not the other way round.
5. Only terminate a backend (`pg_terminate_backend`) after recording its
   full query, transaction start, and blocking chain — the terminated
   session's next retry will recreate the incident unless the cause is fixed.
