---
name: django-select-for-update-and-atomic-boundaries
description: Eliminate race conditions and phantom side effects in Django using atomic() blocks, deterministic lock ordering, and transaction.on_commit.
---
# Concurrency Control & Transaction Boundaries

## Locking & Side Effects
- Always wrap balance updates or state-machine transitions in `transaction.atomic()` with `select_for_update(of=('self',))` (or `skip_locked=True` for job queues), ordering multi-row locks by ascending primary key to prevent deadlocks.
- Never enqueue Celery tasks, send webhooks, or emit emails directly inside `transaction.atomic()`; schedule them via `transaction.on_commit(...)` so workers never read uncommitted rows or fire after a rollback.
- Avoid `ATOMIC_REQUESTS = True` on endpoints that perform slow external HTTP calls, which holds database connections open across network stalls.
