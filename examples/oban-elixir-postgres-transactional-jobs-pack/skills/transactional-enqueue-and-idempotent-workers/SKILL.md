---
name: transactional-enqueue-and-idempotent-workers
description: Enqueue Oban jobs inside Ecto.Multi database transactions and design workers to tolerate at-least-once retries.
---
# Transactional Ecto.Multi Enqueueing & At-Least-Once Idempotency

## Operational Guidance
- Insert Oban jobs via Oban.insert(multi, :job, Worker.new(args)) inside the same PostgreSQL transaction as domain state writes so jobs never execute for rolled-back rows or get lost on process crashes.
- Return {:cancel, reason} for permanent validation failures and {:snooze, seconds} for external rate limits, reserving {:error, reason} for retryable faults with bounded max_attempts.
