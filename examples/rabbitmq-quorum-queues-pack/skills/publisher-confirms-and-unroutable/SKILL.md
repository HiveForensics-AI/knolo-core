# Publisher Confirms and Unroutable Message Detection

AMQP `basic.publish` is fire-and-forget by default: if a TCP connection drops, a queue overflows, or a routing key matches zero bindings, the broker drops the message silently without informing the publisher!

## Guaranteeing durable broker handoff

- Enable **Publisher Confirms** (`confirm.select`) on publishing channels and wait for broker `basic.ack` (either asynchronously in pipelined batches or synchronously on low-rate critical writes) BEFORE marking an outbox row published! For Quorum Queues, `basic.ack` fires ONLY after a Raft majority has persisted the message to disk.
- Always handle `basic.nack` (queue overflow / internal error) and channel close by retrying with backoff using idempotent message IDs.
- Set `mandatory: true` (and handle `basic.return`) OR attach an `alternate-exchange` on exchanges so typos in routing keys never silently discard production events into `/dev/null`!
- Never use AMQP `tx.select` transactions for ordinary durability: Publisher Confirms deliver the exact same durability with 10x–100x higher throughput.
