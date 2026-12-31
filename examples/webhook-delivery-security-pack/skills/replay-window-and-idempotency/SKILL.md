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
   Answer a duplicate with `2xx`, or the sender keeps retrying it.
3. Never commit the event ID on its own. If the process dies between that commit
   and the work, the retry looks like a duplicate and the event is lost. Commit
   the ID in the same transaction as the state change, or make the row the job
   itself: store the payload with a `pending` status, and let a worker finish it
   and pick up rows that were left behind. For an effect outside the database,
   such as a payout, pass the event ID as the idempotency key of that call.
4. Retain event IDs for longer than the provider's whole retry window (commonly
   72 hours to 7 days). A strict timestamp tolerance does not replace this: many
   senders sign each retry with a new timestamp, so an old event arrives with a
   fresh one.
5. Guard stateful updates against out-of-order delivery by comparing monotonic
   event versions or `updatedAt` timestamps (`WHERE version < $incomingVersion`)
   so a delayed older webhook cannot overwrite a newer state.

## Checklist

- [ ] Timestamp is part of the HMAC input, not an unsigned header.
- [ ] Both stale past timestamps and far-future timestamps fail closed.
- [ ] Deduplication uses one atomic unique-key insert, committed together with the work or as the pending job.
- [ ] A crash after the insert leaves something a worker will finish.
- [ ] Event IDs outlive the provider's retry window.
- [ ] State transitions check monotonic sequence/version to resist out-of-order retries.
