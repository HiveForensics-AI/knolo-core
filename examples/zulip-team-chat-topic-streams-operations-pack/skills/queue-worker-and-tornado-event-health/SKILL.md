---
name: queue-worker-and-tornado-event-health
description: Monitor Zulip Tornado event queues, RabbitMQ backlog, and PostgreSQL tsearch workers for real-time delivery.
---
# Tornado Event Queue & RabbitMQ Worker Health Guardrails

## Operational Guidance
- Monitor /var/log/zulip/errors.log and scripts/nagios/check-rabbitmq-queue so stalled email, push-notification, or webhook queue workers are caught before messages back up.
- Keep Redis, Memcached, and RabbitMQ memory limits sized to active concurrent users and verify push-bouncer registration or self-hosted mobile push keys after domain/cert renewals.
