---
name: sidekiq-idempotent-args-and-after-commit
description: Eliminate race conditions and duplicate charges in Sidekiq by passing simple IDs, enqueueing in after_commit, and enforcing idempotent retries.
---
# Sidekiq Idempotency & Transaction Safety

## Job Design Invariants
- Pass only simple primitive JSON arguments (record IDs, timestamps, idempotency keys) to `sidekiq` workers—never serialized ActiveRecord objects or large blobs.
- Enqueue jobs only after the database transaction commits (`after_commit` or `ActiveRecord.after_all_transactions_commit`) so fast workers never hit `ActiveRecord::RecordNotFound`.
- Assume every job may execute at least twice (crash during deploy, Redis failover, retry) and guard external API calls or ledger writes with durable idempotency keys.
