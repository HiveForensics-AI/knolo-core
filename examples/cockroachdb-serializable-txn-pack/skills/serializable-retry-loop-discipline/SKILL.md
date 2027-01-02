# CockroachDB Serializable Isolation & SqlState40001 Retries

## Mandatory Client Retry Handling
CockroachDB runs at `SERIALIZABLE` isolation by default. Concurrent transactions reading and updating overlapping keys can trigger `RETRY_SERIALIZABLE` (`SQLSTATE 40001` / `SqlState40001`) when timestamp pushes fail.
- Wrap every multi-statement read-write transaction in an idempotent application retry loop with exponential backoff + jitter specifically catching `SQLSTATE 40001`.
- Never perform external non-idempotent side effects (charging cards, emitting emails, publishing non-transactional webhooks) inside the retryable SQL transaction block; write an outbox row inside the transaction instead.
- Prefer single-statement SQL (`INSERT ... ON CONFLICT DO UPDATE`, `UPDATE ... RETURNING`) whenever possible so CockroachDB can auto-retry internally before returning rows to the client.\n