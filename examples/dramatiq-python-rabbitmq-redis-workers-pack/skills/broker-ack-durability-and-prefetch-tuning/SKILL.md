---
name: broker-ack-durability-and-prefetch-tuning
description: Configure Dramatiq RabbitMQ brokers with dead-letter queues and balanced worker prefetch multipliers.
---
# Broker Durability, Dead-Letter Queues & Prefetch Sizing

## Operational Guidance
- Prefer RabbitmqBroker over RedisBroker for mission-critical workflows requiring strict delivery acknowledgments and native dead-letter queues, keeping actor payloads small JSON identifiers.
- Lower dramatiq_queue_prefetch for long-running actors so a single worker process does not hoard dozens of queued messages while idle sibling workers wait for work.
