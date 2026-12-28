---
name: vector-pii-redaction-and-internal-metrics
description: Scrub secrets at the edge and monitor telemetry health in Vector with VRL redaction, internal_metrics Prometheus scraping, and tap debugging.
---
# Edge Redaction & Pipeline Observability

## Security & Monitoring
- Redact JWTs, credit cards, API keys, and emails in VRL (`replace!(.message, r'Bearer\s+[A-Za-z0-9._-]+', 'Bearer [REDACTED]')`) before logs leave the VPC or hit third-party SaaS sinks.
- Expose Vector's `internal_metrics` source to Prometheus and alert on `vector_component_errors_total`, `vector_component_discarded_events_total`, and rising `vector_buffer_byte_size`.
- Use `vector tap` against the local GraphQL API during live debugging instead of turning on verbose debug sinks in production.
