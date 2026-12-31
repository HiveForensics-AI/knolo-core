---
name: otlp-batching-and-memory-limiter-guards
description: Place otelcol.processor.memory_limiter first and otelcol.processor.batch before exporters in Alloy OTel pipelines.
---
# OTLP Memory-Limiter Ordering & Bounded Sending Queues

## Operational Guidance
- Always wire otelcol.receiver.otlp -> otelcol.processor.memory_limiter -> otelcol.processor.batch -> otelcol.exporter.* so spike traffic triggers graceful backpressure instead of pod OOMKills.
- Enable persistent file storage extensions on remote_write WAL and OTLP sending queues with capped disk budgets so temporary Mimir/Loki/Tempo outages do not drop telemetry or exhaust node disks.
