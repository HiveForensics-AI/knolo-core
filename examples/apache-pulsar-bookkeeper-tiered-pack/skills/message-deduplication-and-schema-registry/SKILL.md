# Broker Deduplication & Schema Compatibility Enforcement

## Exactly-Once Publish & Safe Evolution
- Enable `brokerDeduplicationEnabled` at the namespace/topic level with deterministic producer names and monotonic sequence IDs so network retries never duplicate ledger entries.
- Enforce `BACKWARD_TRANSITIVE` or `FULL` schema compatibility in Pulsar's built-in Schema Registry and reject untyped `BYTES` producers on governed business topics.\n