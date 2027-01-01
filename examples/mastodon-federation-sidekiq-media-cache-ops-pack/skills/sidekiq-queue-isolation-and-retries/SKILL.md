---
name: sidekiq-queue-isolation-and-retries
description: Stop slow remote federated servers from backing up local user timelines and notifications.
---
# Sidekiq Queue Separation (push/pull/ingress/default)

## Operational Guidance
- Run dedicated Mastodon Sidekiq processes separating fast default/push queues from slow pull/ingress/scheduler queues so unreachable remote instances cannot starve local delivery.
- Size DB_POOL to match Sidekiq concurrency + 2 and place PgBouncer in front of PostgreSQL as instance concurrency grows.
