# Dapr State Store Optimistic Concurrency & Transactional Outbox

## Operational Rules
- Use optimistic concurrency (`concurrency: first-write` with `ETag` validation) on read-modify-write state updates so concurrent service replicas cannot silently overwrite each other's mutations.
- Enable Dapr's built-in Transactional Outbox (`outboxPublishPubsub`, `outboxPublishTopic`) on supported SQL/document state stores when a state update must atomically emit a domain event.
- Set `keyPrefix: appid` (default) unless explicit cross-service state sharing is required, preventing accidental key collisions across microservices sharing one backing store.
- Always configure `actorStateStore: true` only on state stores that support multi-item transactions and ETag concurrency.

## Verification Checklist
- Verify conflicting concurrent writes with stale ETags are rejected with HTTP 409 / gRPC `ABORTED`.
- Confirm state store TLS and auth credentials are sourced from a Dapr Secret Store rather than plaintext YAML.\n