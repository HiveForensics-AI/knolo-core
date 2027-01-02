---
name: cosmosdb-consistency-change-feed-and-ttl
description: Balance latency and consistency in Cosmos DB with Session tokens, process async projections via Change Feed leases, and prune old items using TTL.
---
# Consistency Levels, Change Feed & Lifecycle

## Consistency & Lifecycle
- Default to **Session** consistency (strong read-your-writes within a session at half the RU cost of Strong) and propagate the `x-ms-session-token` across stateless microservices when multiple services touch the same user flow.
- Reuse a **single singleton** `CosmosClient` instance per process in **Direct mode** (not per-request) to avoid SNAT port exhaustion.
- Drive event projections and materialized views via the **Change Feed Processor** (with a dedicated lease container) and expire ephemeral documents using container/item TTL.
