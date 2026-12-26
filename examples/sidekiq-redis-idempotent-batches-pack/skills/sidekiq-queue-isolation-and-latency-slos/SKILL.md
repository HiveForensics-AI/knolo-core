---
name: sidekiq-queue-isolation-and-latency-slos
description: Prevent bulk backfills from starving password resets in Sidekiq by separating queues by latency SLO and monitoring queue latency instead of depth.
---
# Queue Isolation & Latency-Based Alerting

## Scheduling Hygiene
- Separate queues by latency SLA (`critical`, `default`, `mailers`, `bulk`) and run dedicated Sidekiq worker deployments for `critical` vs `bulk` so a 500k-job backfill never delays user-facing emails or webhooks.
- Alert on **queue latency** (`Sidekiq::Queue.new(name).latency > threshold`) rather than raw queue depth, since 10,000 5ms jobs drain faster than 50 30-second jobs.
- Cap `sidekiq_options retry:` intentionally per job class and route dead-set alerts to owners so failing integrations do not silently expire after 21 days.
