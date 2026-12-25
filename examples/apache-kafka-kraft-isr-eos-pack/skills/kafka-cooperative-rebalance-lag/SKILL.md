---
name: kafka-cooperative-rebalance-lag
description: Eliminating stop-the-world rebalances with CooperativeStickyAssignor, static group membership, and dead-letter routing.
---

# Kafka CooperativeStickyAssignor, Consumer Lag & Poison-Pill DLQs

## Rebalance & Consumer Hygiene
- Configure partition.assignment.strategy=CooperativeStickyAssignor (or KIP-848 server-side consumer protocol) and group.instance.id for rolling restarts without stop-the-world revocations.
- Decouple slow downstream calls or route permanent deserialization failures to a dead-letter topic with original partition/offset headers instead of blocking the partition cursor indefinitely.
