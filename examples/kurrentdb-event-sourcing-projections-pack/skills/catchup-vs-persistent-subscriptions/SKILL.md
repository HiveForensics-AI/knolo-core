---
name: catchup-vs-persistent-subscriptions
description: Choose catch-up subscriptions for ordered read models and persistent subscriptions for competing workers.
---
# Catch-Up Read-Model Checkpointing vs Persistent Competing Consumers

## Operational Guidance
- Use client-managed catch-up subscriptions (storing the stream position atomically in the same database transaction as the read-model update) whenever strict global ordering and exactly-once projection semantics matter.
- Reserve KurrentDB Persistent Subscriptions for competing-consumer side effects (webhooks, notifications) with explicit MaxRetryCount, MessageTimeout, and parked-message replay alerting.
