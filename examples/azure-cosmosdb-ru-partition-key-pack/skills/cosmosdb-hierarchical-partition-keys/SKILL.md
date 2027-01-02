---
name: cosmosdb-hierarchical-partition-keys
description: Avoid hot physical partitions and 20 GB logical caps in Azure Cosmos DB using Hierarchical Partition Keys and explicit partitionKey query scoping.
---
# Cosmos DB Partition Key Architecture

## Partitioning Invariants
- Design `cosmosdb` partition keys for high cardinality and uniform RU distribution; for multi-tenant workloads where large tenants exceed the **20 GB** single logical-partition cap, use **Hierarchical Partition Keys** (`/tenantId`, `/userId`, `/sessionId`) to break the 20 GB limit while keeping tenant-scoped queries targeted.
- Always pass explicit `partitionKey` on reads, writes, and `Query` calls—cross-partition fanout queries burn exponentially more RUs and spike tail latency as physical partitions grow.
- Prefer 1 RU **Point Reads** (`ReadItemAsync(id, partitionKey)`) over SQL `SELECT * FROM c WHERE c.id = @id` (~3+ RUs).
