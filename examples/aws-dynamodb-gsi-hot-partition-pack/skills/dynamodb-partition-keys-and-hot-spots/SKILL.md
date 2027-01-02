---
name: dynamodb-partition-keys-and-hot-spots
description: Eliminate ProvisionedThroughputExceededException throttling in AWS DynamoDB by designing high-cardinality partition keys and banning production Scan queries.
---
# DynamoDB Partition Key & Hot-Spot Prevention

## Access-Pattern Invariants
- Design `dynamodb` partition keys (`PK`) with high cardinality and uniform write distribution (remember each physical partition caps at `1,000 WCU` / `3,000 RCU` and 10 GB per item collection if an LSI exists).
- For naturally hot keys (e.g. viral status counters or global event logs), append bounded write-sharding suffixes (`EVENT#2026-12-27#0..15`) and scatter-gather on read.
- Ban `Scan` operations in production request paths; model every required query up front via `PK`/`SK` composites or sparse GSIs (`Query` only).
