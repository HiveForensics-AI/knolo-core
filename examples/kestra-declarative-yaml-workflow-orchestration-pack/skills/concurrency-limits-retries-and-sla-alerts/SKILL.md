---
name: concurrency-limits-retries-and-sla-alerts
description: Protect downstream warehouses with Kestra flow concurrency limits, exponential retries, and error handlers.
---
# Flow Concurrency Caps, Exponential Backoff & SLA Error Handlers

## Operational Guidance
- Declare concurrency.limit and concurrency.behavior (QUEUE or CANCEL) on scheduled ETL flows so backfills or slow upstream APIs never launch overlapping duplicate runs.
- Attach flow-level errors tasks (Slack/PagerDuty/Webhook) and per-task timeout + retry (type: exponential) blocks so transient HTTP 429/503 responses recover cleanly without silent hangs.
