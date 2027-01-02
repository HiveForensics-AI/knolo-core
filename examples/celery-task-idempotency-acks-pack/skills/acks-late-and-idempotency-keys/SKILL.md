# Celery acks_late, Reject-On-Lost & Strict Idempotency

## At-Least-Once Execution Discipline
By default Celery acknowledges tasks immediately upon receipt (at-most-once: a killed worker silently drops the job). Switching to `acks_late=True` + `task_reject_on_worker_lost=True` upgrades to at-least-once delivery, which makes idempotency mandatory.
- Pass a stable business idempotency key (e.g. `invoice_id`, `event_id`) in task arguments and enforce a unique database constraint or atomic state transition (`WHERE status = 'pending'`) before running irreversible work.
- Never pass live ORM model objects or raw secrets in Celery payloads; pass primary-key IDs and re-fetch authoritative state from the database inside the worker.\n