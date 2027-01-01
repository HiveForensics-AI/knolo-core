---
name: quorum-queues-and-poison-message-limits
description: Replace legacy mirrored queues with Raft-backed durability.
---
# Quorum Queue Replication & Poison-Message Dead-Lettering

## Operational Guidance
- Declare x-queue-type: quorum across odd-sized RabbitMQ clusters (3 or 5 nodes) and set x-delivery-limit with a dead-letter exchange so poison messages cannot loop forever.
- Set per-channel basic.qos prefetch counts conservatively (e.g., 20–100) so one slow worker never starves healthy consumers.
