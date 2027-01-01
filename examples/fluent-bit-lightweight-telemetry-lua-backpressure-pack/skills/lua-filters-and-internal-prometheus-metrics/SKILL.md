---
name: lua-filters-and-internal-prometheus-metrics
description: Redact PII/secrets in-flight with Lua filters and monitor dropped chunks via HTTP metrics.
---
# Lua Enrichment Filters & Internal Health Metrics

## Operational Guidance
- Keep Lua filter scripts minimal, pre-compile patterns outside the callback function, and return code 0 when records are unmodified to avoid unnecessary serialization.
- Enable HTTP_Server On and scrape /api/v1/metrics/prometheus to alert on fluentbit_output_dropped_records_total and fluentbit_storage_overlimit.
