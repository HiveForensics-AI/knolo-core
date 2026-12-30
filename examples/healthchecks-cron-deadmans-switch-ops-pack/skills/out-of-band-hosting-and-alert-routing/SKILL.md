---
name: out-of-band-hosting-and-alert-routing
description: Host Healthchecks outside the primary cluster with PostgreSQL backups and tiered Slack/PagerDuty integrations.
---
# Out-of-Band Hosting & Tag-Based Alert Escalation

## Operational Guidance
- Host self-hosted Healthchecks in an independent region/account from your main production cluster backed by PostgreSQL, running sendalerts and sendreports continuously with supervised health checks.
- Tag checks by severity (tier1-page, tier2-slack) and attach distinct Healthchecks Integrations per tag so critical database backup failures page on-call while non-urgent report jobs notify Slack.
