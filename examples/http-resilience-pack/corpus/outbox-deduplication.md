# Transactional Outbox and Consumer Deduplication Checklist

- Write domain state changes and outbound event records in the same local database transaction (transactional outbox pattern).
- Publish outbox rows asynchronously with at-least-once delivery; never hold a database transaction open across an outbound HTTP or broker call.
- Assign each outbox event a deterministic `event_id` and require consumers to enforce a unique constraint on `event_id` before applying side effects.
- Record dead-letter payloads with original headers, attempt count, and last failure code so operators can replay safely after fixing downstream bugs.
