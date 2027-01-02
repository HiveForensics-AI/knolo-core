---
name: rabbitmq-confirms-prefetch-qos
description: Guaranteeing broker persistence with publisher confirms, mandatory routing, and bounded basic.qos prefetch counts.
---

# RabbitMQ Publisher Confirms, Manual Acks & Prefetch QoS Bounds

## Backpressure & Delivery Guarantees
- Enable Publisher Confirms (`confirm.select`) with persistent delivery mode (`delivery_mode=2`) and handle `basic.return` / `nack` so unroutable or disk-alarm-blocked writes surface immediately.
- Always set a bounded `basic.qos` `prefetch_count` (typically 10-100) on manual-ack consumers; leaving prefetch unlimited (`0`) floods one consumer's memory and starves sibling workers.
