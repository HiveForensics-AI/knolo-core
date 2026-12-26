---
name: replay-and-idempotency
description: Prevent webhook replay attacks with signed timestamp windows and enforce idempotent event processing.
---

# Replay Protection and Idempotent Webhook Processing

## Core Rules

1. **Bind the timestamp into the signed payload.** A timestamp header checked outside the HMAC signature can be forged by an attacker replaying an older payload. Compute the HMAC over `${timestamp}.${rawBody}` (or the provider's documented signed-header scheme).
2. **Enforce a strict freshness window.** Reject webhooks whose signed timestamp is older than the allowed skew window (typically 300 seconds / 5 minutes) or unreasonably far in the future (for example, more than 60 seconds ahead of server UTC time).
3. **Deduplicate by stable event ID.** Network retries mean legitimate webhooks can arrive more than once within the 5-minute window. Persist each processed `event_id` in a durable store with a `UNIQUE` constraint before applying side effects (charges, provisioning, emails).
4. **Use atomic claim-before-work semantics.** Insert the `event_id` with status `processing` inside a database transaction (or `INSERT ... ON CONFLICT DO NOTHING`). If the insert reports a duplicate, return `200 OK` immediately without re-executing business logic.
5. **Handle out-of-order events explicitly.** Never assume webhooks arrive in causal order (for example, `payment.succeeded` may arrive before `invoice.created`). Compare resource version numbers or timestamps before overwriting state.

## Verification Checklist

- A valid payload replayed with a timestamp 6 minutes in the past is rejected with `401` or `400`.
- Delivering the exact same `event_id` concurrently across two requests executes the side effect exactly once.
- Out-of-order state transitions do not regress a newer resource state to an older one.
