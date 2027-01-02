---
name: pagerduty-dedup-key-and-auto-resolve
description: Eliminate duplicate pages during outages in PagerDuty by sending deterministic dedup_key values, pairing trigger with resolve events, and grouping incidents.
---
# PagerDuty Deduplication & Storm Suppression

## Signal Quality Rules
- Always send a deterministic `dedup_key` (e.g. `${service}:${alertname}:${cluster}:${region}`) on `pagerduty` Events API v2 `trigger`, `acknowledge`, and `resolve` calls—never include per-pod timestamps or unique UUIDs in `dedup_key`, which turns one outage into 200 separate wake-up pages.
- Enable **Intelligent Alert Grouping** (or time/content-based grouping) per technical service so cascading downstream symptom alerts collapse into one single incident.
- Require every paging alert to carry an explicit **runbook URL** and observable symptom summary; route non-actionable `warning` / disk-70% alerts to Slack/Jira tickets via Event Orchestration, reserving high-urgency mobile pages strictly for customer-impacting SLO burns.
