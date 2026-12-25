---
name: durable-objects-consistency-and-alarms
description: Design single-writer Durable Objects with atomic storage transactions, idempotent alarms, and Hibernation WebSockets.
---
# Durable Objects Transactional Storage & Alarm Scheduling

## Input Gates & Single-Writer Consistency
- Rely on Durable Object input/output gates for transactional storage reads and writes, but never hold in-memory locks across external `fetch()` calls because other incoming requests may interleave.
- Keep per-object state sharded by natural aggregate key (room, tenant, rate-limit bucket) rather than routing global traffic through one hot Durable Object.

## Alarms & Hibernation
- Treat `alarm()` handlers as at-least-once: persist an idempotency watermark inside `state.storage.transaction(...)` before emitting external webhooks or billing events.
- Use the WebSocket Hibernation API (`ctx.acceptWebSocket`) for idle connections so long-lived clients do not consume continuous Worker duration billing.
