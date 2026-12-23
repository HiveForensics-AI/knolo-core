# Stream Retention Policies, Deduplication, and Discard Rules

Confusing JetStream's three stream retention policies causes either premature message deletion or blocked consumer creation.

## Choosing the exact retention policy

- `LimitsPolicy` (default): retains messages up to `max_msgs`, `max_bytes`, or `max_age`, allowing multiple independent durable consumers to replay history freely.
- `WorkQueuePolicy`: deletes each message the instant it is acknowledged by its consumer — enforces **strictly ONE** consumer per overlapping subject filter! Trying to attach a second overlapping consumer fails immediately.
- `InterestPolicy`: retains messages ONLY while at least one registered consumer matches the subject; if zero consumers exist at publish time, the message is dropped immediately!

## Idempotent publishing and backpressure

- Pass a unique `Nats-Msg-Id` header on every publish paired with `duplicate_window` (for example `2m`) so publisher retries after network blips never duplicate messages inside the stream.
- Set `Discard: DiscardNew` (instead of default `DiscardOld`) on financial/audit streams so a full stream rejects new publishes with explicit backpressure rather than silently deleting unconsumed older messages!
