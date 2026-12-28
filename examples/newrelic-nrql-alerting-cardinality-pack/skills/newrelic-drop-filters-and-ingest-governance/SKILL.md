---
name: newrelic-drop-filters-and-ingest-governance
description: Keep New Relic per-GB ingest costs predictable using NerdGraph NRQL Drop Rules, PII obfuscation rules, and Data Management Hub audits.
---
# Ingest Cost & PII Governance

## Data Management
- Configure **Drop Data Rules** via Terraform/NerdGraph (`DROP_DATA` for healthcheck/debug noise, `DROP_ATTRIBUTES` for oversized unneeded JSON/SQL attributes) so junk telemetry is discarded at ingest before billing.
- Add server-side **Log Obfuscation Rules** (regex masks for bearer tokens, emails, credit cards) as defense in depth alongside agent-level scrubbing.
- Audit `NrConsumption` (`SELECT sum(GigabytesIngested) FROM NrConsumption FACET usageMetric TIMESERIES`) weekly and alert on >30% day-over-day ingest anomalies.
