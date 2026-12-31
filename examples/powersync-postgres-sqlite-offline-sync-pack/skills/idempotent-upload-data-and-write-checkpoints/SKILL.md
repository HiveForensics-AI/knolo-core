---
name: idempotent-upload-data-and-write-checkpoints
description: Implement idempotent backend write endpoints for PowerSync client crud queues with server-side authorization.
---
# Idempotent uploadData APIs & Server-Side Authorization

## Operational Guidance
- Treat client-side SQLite mutations in uploadData as untrusted requests: re-validate every INSERT/UPDATE/DELETE on your backend API with row-level authorization, schema validation, and idempotency keys (client-generated UUIDs) so retried offline batches never duplicate writes.
- Handle permanent 4xx validation errors explicitly in uploadData (recording/discarding bad mutations cleanly) so a single invalid offline row does not head-of-line block the entire client upload queue.
