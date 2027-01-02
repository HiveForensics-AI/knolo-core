---
name: rabbitmq-alarms-channels-heartbeats
description: Avoiding connection/channel churn, separating publisher and consumer connections, and honoring consumer_timeout.
---

# RabbitMQ Memory/Disk Alarms, Channel Reuse & Consumer Timeouts

## Connection & Broker Stability
- Separate publisher and consumer TCP connections: when a RabbitMQ memory or disk alarm triggers, the broker blocks publisher sockets via TCP flow control; sharing a connection deadlocks consumers trying to drain the backlog.
- Reuse long-lived connections/channels rather than opening a connection per message, and keep processing time strictly under `consumer_timeout` (default 30 minutes).
