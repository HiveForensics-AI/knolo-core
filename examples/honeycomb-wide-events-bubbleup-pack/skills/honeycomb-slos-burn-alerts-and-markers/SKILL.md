---
name: honeycomb-slos-burn-alerts-and-markers
description: Replace noisy static threshold alerts in Honeycomb with SLI-driven SLO Burn Alerts and automated CI deployment Markers.
---
# SLO Burn Alerts & Deploy Markers

## Reliability Workflows
- Define **SLIs** as clean Honeycomb Derived Columns (`IF(AND(EQUALS($http.status_code, 200), LT($duration_ms, 500)), 1, 0)`) and pair every Tier-1 SLO with two **Burn Alerts**: a fast exhaustion alert (e.g. `2h–4h` exhaustion -> PagerDuty page) and a slow budget-burn alert (`24h` -> Slack ticket).
- Post Honeycomb **Markers** (`POST /1/markers/{dataset}`) automatically from CI/CD on every deployment and feature-flag toggle so regressions align visually with the exact commit.
- Use `service.name` consistently across OpenTelemetry SDKs so cross-service traces render cleanly in Service Map.
