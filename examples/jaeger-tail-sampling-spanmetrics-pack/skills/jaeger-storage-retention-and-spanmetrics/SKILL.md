---
name: jaeger-storage-retention-and-spanmetrics
description: Derive accurate RED metrics before tail sampling using the OTel spanmetrics connector and enforce index retention on Jaeger storage.
---
# SpanMetrics & Jaeger Storage Operations

## Storage & Metrics
- Run the OpenTelemetry `spanmetrics` connector **before** tail sampling so service latency histograms and error counters reflect 100% of real traffic rather than biased sampled traces.
- Enforce strict index lifecycle retention (typically 3–14 days for hot traces) on Elasticsearch/OpenSearch/Cassandra/ClickHouse backends backing Jaeger.
- Cap attributes per span (`OTEL_SPAN_ATTRIBUTE_COUNT_LIMIT=128`) and attribute value length (`OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT=2048`) to block giant serialized payloads from bloating trace storage.
