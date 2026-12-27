---
name: dynamodb-conditional-writes-ttl-and-pitr
description: Guarantee race-free DynamoDB mutations with ConditionExpression, expire ephemeral items cleanly with TTL + Streams, and enable PITR.
---
# Conditional Integrity, TTL & Backup Safety

## Durability & Concurrency
- Enforce uniqueness and optimistic locking with `ConditionExpression` (`attribute_not_exists(PK)` or `version = :expected`) instead of read-modify-write races, reserving `TransactWriteItems` (2x WCU cost) for multi-item atomic invariants.
- Configure DynamoDB **TTL** (numeric Unix epoch seconds) to delete expired sessions/idempotency records at zero WCU cost, filtering `ttl > :now` in reads because TTL background deletion can lag up to 48 hours.
- Enable Point-in-Time Recovery (PITR) and `DeletionProtectionEnabled` on every production table.
