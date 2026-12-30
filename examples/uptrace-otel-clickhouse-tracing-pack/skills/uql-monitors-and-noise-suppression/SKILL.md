---
name: uql-monitors-and-noise-suppression
description: Author Uptrace UQL error/latency monitors with grouping keys, evaluation windows, and alert deduplication.
---
# Signal-Focused UQL Monitors & Incident Noise Suppression

## Operational Guidance
- Write Uptrace monitors using p95/p99 latency and error-ratio expressions grouped by service_name and http_route over 5-minute windows rather than triggering on single transient 500 spans.
- Configure alert notification routing (Slack/PagerDuty/Webhook) with explicit repeat intervals and maintenance silences so on-call engineers receive actionable root-cause trace links.
