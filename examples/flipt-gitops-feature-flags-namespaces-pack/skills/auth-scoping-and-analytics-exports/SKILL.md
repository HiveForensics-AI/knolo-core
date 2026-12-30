---
name: auth-scoping-and-analytics-exports
description: Protect Flipt APIs with namespace-scoped tokens/OIDC and export evaluation telemetry to ClickHouse/Prometheus.
---
# Namespace-Scoped Auth & Evaluation Telemetry Hygiene

## Operational Guidance
- Enable Flipt authentication (OIDC for human UI + namespace-scoped static/JWT tokens for SDK clients) and block anonymous read/write access on any external-facing Flipt ingress.
- Export Flipt Prometheus metrics and ClickHouse/OTel evaluation analytics with bounded entity-ID cardinality so dashboards track rollout ratios without blowing metric memory.
