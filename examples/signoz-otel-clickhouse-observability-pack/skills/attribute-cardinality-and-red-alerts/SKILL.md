---
name: attribute-cardinality-and-red-alerts
description: Strip unbounded URL IDs and alert on service RED metrics (Rate, Errors, Duration) in SigNoz.
---
# Span Attribute Cardinality Hygiene & Service RED Alerting

## Operational Guidance
- Normalize HTTP route attributes (http.route=/orders/:id instead of raw URL paths with UUIDs) in instrumentation or OTel transform processors so ClickHouse materialized views stay fast and low-cardinality.
- Build SLO burn-rate alerts from SigNoz signoz_calls_total and signoz_latency_bucket span metrics rather than running expensive raw-span full scans every minute.
