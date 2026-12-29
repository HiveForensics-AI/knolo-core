# Consumer Backpressure: Pull Consumers, `MaxAckPending`, and `AckWait`

Classic push consumers can overwhelm slow workers and complicate horizontal scaling; modern JetStream architectures standardize on durable **Pull Consumers**.

## Mandatory consumer parameters

- Always use `AckExplicit` for reliable processing (never `AckNone` when work must not be lost on crash) and set `MaxDeliver` (for example `5`) paired with a Dead-Letter handler subscribing to `$JS.EVENT.ADVISORY.CONSUMER.MAX_DELIVERIES.<stream>.<consumer>` so poison messages do not redeliver infinitely!
- Tune `AckWait` strictly above worst-case handler latency — for legitimately long jobs, call `msg.InProgress()` periodically to reset the `AckWait` timer cleanly rather than setting a 2-hour `AckWait` that delays crash recovery.
- Bound concurrent unacknowledged work per consumer group via `MaxAckPending` (default 1,000) and use `msg.NakWithDelay(backoff)` on transient downstream errors instead of immediate `Nak()` tight retry loops!
