---
name: stream-granularity-and-optimistic-concurrency
description: Design bounded aggregate streams in KurrentDB with ExpectedRevision checks and explicit idempotency EventIds.
---
# Bounded Aggregate Streams & Optimistic Concurrency Control

## Operational Guidance
- Keep event streams scoped to single aggregates or bounded time windows (for example order-123 or ledger-2026-12) and always append with an explicit ExpectedRevision rather than ExpectedRevision.Any to prevent silent lost updates.
- Generate deterministic UUID v5 EventIds per business command so KurrentDB server-side idempotency deduplicates network retries automatically without writing duplicate domain events.
