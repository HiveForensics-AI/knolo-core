---
name: rabbitmq-quorum-queues-raft
description: Replacing deprecated mirrored queues with Raft Quorum Queues and bounding poison-pill loops via QuorumQueueDeliveryLimit.
---

# RabbitMQ Quorum Queues, Raft Replication & QuorumQueueDeliveryLimit

## High-Availability Queue Defaults
- Use Raft-backed Quorum Queues (`x-queue-type: quorum`) across 3 or 5 broker nodes for all durable workloads instead of removed classic mirrored queues.
- Set `x-delivery-limit` (QuorumQueueDeliveryLimit) alongside a dead-letter exchange (`x-dead-letter-exchange`) with `x-dead-letter-strategy: at-least-once` so poison messages cannot requeue forever and burn CPU.
