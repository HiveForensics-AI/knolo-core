---
name: internal-telemetry-and-pii-redaction
description: Detect dropped telemetry spans early and strip sensitive tokens before export.
---
# OTel Internal Metrics, Redaction Processor & TLS

## Operational Guidance
- Add redaction or transform processors to drop Authorization, Cookie, and credit-card/PII attributes at the collector edge before shipping to Tempo/ClickHouse/Datadog.
- Scrape OTel Collector :8888/metrics to alert on otelcol_exporter_send_failed_spans and otelcol_processor_refused_spans.
