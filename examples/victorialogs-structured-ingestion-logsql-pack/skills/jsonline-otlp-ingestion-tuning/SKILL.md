---
name: jsonline-otlp-ingestion-tuning
description: Batch Fluent Bit, Vector, and OpenTelemetry logs into VictoriaLogs JSONLine/OTLP endpoints with gzip compression.
---
# High-Throughput JSONLine & OTLP Log Ingestion Pipelines

## Operational Guidance
- Configure collectors (Vector, Fluent Bit) to send gzip-compressed JSONLine batches (1-4 MB uncompressed) to /insert/jsonline with explicit _stream_fields, _msg_field, and _time_field parameters.
- Preserve numeric and structured status/duration fields at ingestion rather than flattening them into unstructured message text so LogsQL statistical pipes operate without regex extraction.
