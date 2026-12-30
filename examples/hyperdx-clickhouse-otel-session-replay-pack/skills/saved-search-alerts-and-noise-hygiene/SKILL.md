---
name: saved-search-alerts-and-noise-hygiene
description: Build HyperDX saved-search threshold alerts with group-by dimensions and webhook/Slack routing.
---
# Actionable Saved-Search Alerts & Grouping Hygiene

## Operational Guidance
- Create HyperDX alerts on explicit error-rate or latency queries grouped by service.name and route rather than raw ungrouped log text matches, preventing alert storms during single-service incidents.
- Validate alert evaluation windows and threshold counts against historical 7-day baselines in HyperDX charts before routing notifications to on-call PagerDuty webhooks.
