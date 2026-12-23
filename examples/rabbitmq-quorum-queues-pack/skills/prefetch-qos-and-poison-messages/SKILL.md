# Consumer Prefetch (`basic.qos`) and Poison-Message Protection

Leaving `basic.qos` unset (`prefetch = 0`, unlimited) pushes the entire queue backlog into one consumer's socket buffer, starving sibling consumers and causing OOM crashes!

## Safe consumer and poison-pill tuning

- Always set explicit per-consumer `basic.qos(prefetch_count=N, global=False)` (typically `10`–`50` for fast workers, `1`–`5` for slow CPU/DB jobs) and use manual acknowledgments (`auto_ack=False`), acking strictly AFTER durable side effects finish.
- Set `x-delivery-limit` (for example `5`) on EVERY Quorum Queue paired with a Dead-Letter Exchange (`x-dead-letter-exchange`) and `x-dead-letter-strategy: at-least-once` (when dead-lettering into another Quorum Queue!): without `x-delivery-limit`, a single malformed payload that crashes consumers requeues in an infinite crash loop forever!
- Respect `consumer_timeout` (default 30 minutes in RabbitMQ 3.12+): if a consumer holds an unacked delivery longer than `consumer_timeout`, RabbitMQ closes its channel with `PRECONDITION_FAILED` — keep jobs short or checkpoint long workflows cleanly.
