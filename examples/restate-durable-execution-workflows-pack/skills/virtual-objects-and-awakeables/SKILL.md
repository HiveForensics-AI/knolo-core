---
name: virtual-objects-and-awakeables
description: Use Restate Virtual Objects for single-writer keyed state and Awakeables for durable webhook callbacks.
---
# Keyed Virtual Objects & Durable Webhook Awakeables

## Operational Guidance
- Model per-order, per-wallet, or per-session state machines as Restate Virtual Objects so exclusive handlers serialize writes per key automatically without distributed Redis locks, while `shared` handlers serve concurrent reads.
- Use `ctx.awakeable()` plus an idempotency key for long-running external webhooks or human approvals: persist the awakeable ID with the external call, suspend the handler with zero compute cost, and resolve/reject it cleanly when the callback arrives.
