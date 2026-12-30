---
name: otel-trace-and-session-replay-linking
description: Propagate W3C traceparent headers from browser SDKs to backend services for HyperDX session-to-trace correlation.
---
# Frontend Session Replay to Backend OTel Trace Correlation

## Operational Guidance
- Configure browser CORS allowed headers (traceparent, tracestate) and @hyperdx/browser tracePropagationTargets explicitly to your own API domains so frontend clicks and errors link directly to backend distributed traces without leaking trace headers to third-party origins.
- Enable strict privacy masking (maskAllInputs, blockClass on sensitive DOM containers) in session replay capture so passwords, payment forms, and PII never enter ClickHouse.
