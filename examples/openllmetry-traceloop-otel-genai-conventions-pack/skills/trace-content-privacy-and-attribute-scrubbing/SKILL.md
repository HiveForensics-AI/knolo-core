---
name: trace-content-privacy-and-attribute-scrubbing
description: Control prompt/completion capture via TRACELOOP_TRACE_CONTENT and scrub secrets in the OTel Collector.
---
# Prompt Privacy Toggles & Collector-Side Attribute Scrubbing

## Operational Guidance
- Set TRACELOOP_TRACE_CONTENT=false in regulated environments so OpenLLMetry records latency, model, finish reason, and token counts without transmitting raw user prompts or completions.
- Pair SDK instrumentation with an OpenTelemetry Collector transform/redaction processor to strip API keys and enforce max attribute length caps before exporting to downstream backends.
