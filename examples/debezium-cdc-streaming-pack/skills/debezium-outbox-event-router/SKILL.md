# Debezium Outbox Event Router & Tombstone Semantics

## Operational Rules
- Decouple internal relational schemas from downstream Kafka consumers by writing domain events to a dedicated `outbox` table and transforming them via the `EventRouter` SMT.
- Delete or partition-drop processed outbox rows safely after commit; Debezium captures the `INSERT` from WAL even if the row is deleted immediately in the same transaction.
- Handle Debezium `DELETE` events and subsequent null-payload tombstones explicitly in downstream compacted topics so consumers never crash with null-pointer dereferences.
- Propagate trace context headers (`traceparent`) through `transforms.outbox.table.fields.additional.placement` for end-to-end distributed observability.

## Verification Checklist
- Verify `EventRouter` routes events to expected topic names keyed by `aggregateid`.
- Confirm downstream consumers gracefully ignore or compact tombstone records.\n