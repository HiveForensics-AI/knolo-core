---
name: hasura-event-triggers-and-idempotency
description: Keep Hasura Event Triggers fast and reliable by handling at-least-once webhook delivery idempotently and pruning hdb_catalog.event_log.
---
# Event Trigger Reliability & Table Hygiene

## Async Workflows
- Treat Hasura Event Trigger webhook deliveries as **at-least-once**: deduplicate using the unique `event.id` payload field and verify a shared HMAC/header secret on every webhook handler.
- Scope trigger column listeners strictly (`columns: [status]`, not `*`) and configure bounded `num_retries` + `interval_sec` + `timeout_sec` so slow downstream services do not back up the event poller.
- Enable automatic pruning (`cleanup_config`) on `hdb_catalog.event_log` and `hdb_catalog.event_invocation_logs` so millions of historical trigger logs do not bloat PostgreSQL.
