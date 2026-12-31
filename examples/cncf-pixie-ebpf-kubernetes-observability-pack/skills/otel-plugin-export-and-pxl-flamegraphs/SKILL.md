---
name: otel-plugin-export-and-pxl-flamegraphs
description: Export long-term Pixie eBPF RED metrics via the OpenTelemetry plugin and run PxL scripts for live triage.
---
# OpenTelemetry Long-Term Export & Live PxL Triage

## Operational Guidance
- Remember that Pixie PEM tables retain only minutes-to-hours of hot in-memory ring-buffer data: enable the Pixie OpenTelemetry plugin to stream aggregated HTTP/gRPC/SQL RED metrics and spans to Mimir/Tempo/ClickHouse for long-term retention.
- Use built-in PxL scripts (px/http_data, px/mysql_data, px/pod_cpu_flamegraph) during incidents to pinpoint slow SQL queries and Go/Rust CPU hotspots without restarting or re-instrumenting pods.
