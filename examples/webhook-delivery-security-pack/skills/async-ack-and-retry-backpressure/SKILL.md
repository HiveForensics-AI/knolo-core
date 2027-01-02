---
name: async-ack-and-retry-backpressure
description: Acknowledge inbound webhooks quickly and bound outbound retries, timeouts, and response reads.
---

# Async Acknowledgment and Retry Backpressure

## Hazard

Performing slow database migrations, LLM calls, or third-party API requests
synchronously inside an inbound webhook handler causes sender timeouts (often
3 to 10 seconds), triggering retry storms and duplicate processing. On the
outbound dispatcher side, unbounded retries, missing connect/read timeouts, or
reading an entire malicious receiver response body into memory causes worker
exhaustion and out-of-memory crashes.

## Rules

1. Inbound handlers should do only four things synchronously before returning
   `200` or `202`: enforce body size limit, verify signature and replay window,
   persist the event ID and payload together in one durable write, and signal a
   worker. The worker also polls for unfinished rows, so a lost signal only
   delays an event.
2. Outbound dispatchers must set explicit connect, TLS, and total request
   timeouts (for example 3s connect, 10s total) and cap response body reads to
   a small fixed diagnostic slice (for example 4 KiB) before destroying the
   response stream.
3. Retry only transient failures (`408`, `425`, `429`, `5xx`, network/TLS
   timeouts) using exponential backoff with full jitter, capped delay, and a
   bounded retry budget before moving the delivery to a dead-letter queue:

```js
export function retryDelayMs(attempt, baseMs = 1000, capMs = 3_600_000, rand = Math.random) {
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.floor(rand() * exp);
}
```

4. Honor receiver `Retry-After` headers on `429`/`503` (bounded to the
   dispatcher's maximum delay cap) and trip a per-endpoint circuit breaker when
   an endpoint fails continuously so one dead tenant cannot starve other
   tenants' queues.

## Checklist

- [ ] Inbound webhook verifies signature, persists atomically, and replies 2xx before heavy work.
- [ ] Outbound delivery enforces connect + total timeouts and caps response body reads.
- [ ] Non-retryable `4xx` responses (except `408`/`425`/`429`) stop immediately instead of retrying.
- [ ] Retries use bounded exponential backoff with jitter and per-endpoint isolation.
