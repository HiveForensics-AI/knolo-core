---
name: replay-window-and-idempotency
description: Prevent webhook replay attacks, duplicate side effects, and out-of-order state regressions.
---

# Webhook Replay Window and Idempotency

## Hazard

An HMAC over the body alone remains valid forever: any captured request can be
replayed hours later to trigger duplicate payouts, provisioning, or license
grants. Even legitimate webhook providers deliver the same event more than once
under network retries or deliver newer and older events out of order.

## Rules

1. Bind a Unix timestamp into the signed input (`${timestamp}.${rawBody}`) and
   reject timestamps outside a tight tolerance window (typically `300` seconds
   in the past or `60` seconds in the future):

```js
export function isWithinReplayWindow(timestampSeconds, nowSeconds, maxPast = 300, maxFuture = 60) {
  if (!Number.isSafeInteger(timestampSeconds)) return false;
  const delta = nowSeconds - timestampSeconds;
  return delta <= maxPast && delta >= -maxFuture;
}
```

2. Deduplicate by `(provider, eventId)` using an atomic database `UNIQUE`
   constraint (`INSERT ... ON CONFLICT DO NOTHING`) rather than a check-then-act
   `SELECT` followed by `INSERT`, which races under concurrent redeliveries.
3. Retain processed event IDs for longer than the maximum provider retry
   window (commonly 72 hours to 7 days), or pair short-term event-ID retention
   with strict timestamp tolerance so expired events cannot bypass eviction.
4. Guard stateful updates against out-of-order delivery by comparing monotonic
   event versions or `updatedAt` timestamps (`WHERE version < $incomingVersion`)
   so a delayed older webhook cannot overwrite a newer state.

## Checklist

- [ ] Timestamp is part of the HMAC input, not an unsigned header.
- [ ] Both stale past timestamps and far-future timestamps fail closed.
- [ ] Deduplication uses a single atomic unique-key insert before running side effects.
- [ ] State transitions check monotonic sequence/version to resist out-of-order retries.
