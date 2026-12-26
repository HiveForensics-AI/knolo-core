---
name: jaeger-w3c-tracecontext-and-span-hygiene
description: Keep Jaeger traces unbroken across HTTP and message queues with W3C traceparent headers, Span Links, and parameterized span names.
---
# Context Propagation & Span Naming Hygiene

## Instrumentation Standards
- Standardize on W3C `traceparent` / `tracestate` propagation across all services (and include `b3` only during legacy migration) so cross-language traces never fragment into orphan roots.
- Use parameterized route templates (`GET /orders/{id}`) as span names instead of raw URLs with UUIDs, preventing Jaeger UI and SpanMetrics cardinality explosions.
- Inject trace context into Kafka/SQS message headers and connect batch consumers via OpenTelemetry **Span Links** rather than creating giant multi-thousand-child fan-in traces.
