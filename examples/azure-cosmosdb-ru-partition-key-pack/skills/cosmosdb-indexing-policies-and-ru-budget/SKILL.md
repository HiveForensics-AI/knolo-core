---
name: cosmosdb-indexing-policies-and-ru-budget
description: Cut Azure Cosmos DB write RU consumption 50%+ by excluding unqueried paths from indexingPolicy and tuning SDK 429 retry budgets.
---
# Indexing Policy & RU/s Cost Governance

## Throughput Optimization
- Replace the default wildcard `/*` indexing policy on write-heavy containers with explicit `includedPaths` (only queried properties) and `excludedPaths` for large blobs/arrays, cutting write RU consumption and index storage dramatically.
- Add explicit **Composite Indexes** for multi-column `ORDER BY` queries and track `x-ms-request-charge` per operation in logs/APM to catch unindexed scans early.
- Use Autoscale RU/s for spiky production traffic (scales 10%–100% instantly) and configure SDK `MaxRetryAttemptsOnRateLimitedRequests` with `429` telemetry alerts.
