---
name: service-bus-sessions-and-deduplication
description: Enforce strict per-entity FIFO ordering in Azure Service Bus using RequiresSession with fine-grained SessionIds and duplicate-detection windows.
---
# FIFO Ordering Sessions & Duplicate Detection

## Ordering & Deduplication
- Enable `RequiresSession = true` at queue/subscription creation time and set `SessionId` to the finest entity key (`orderId`/`tenantId`) so Azure Service Bus guarantees strict FIFO ordering per session while scaling different sessions in parallel across workers.
- Tune `MaxConcurrentSessions` and `SessionIdleTimeout` so workers release idle sessions quickly instead of starving active sessions.
- Enable `RequiresDuplicateDetection` with a bounded `DuplicateDetectionHistoryTimeWindow` (e.g. `10m–1h`) and deterministic `MessageId` values on producers.
