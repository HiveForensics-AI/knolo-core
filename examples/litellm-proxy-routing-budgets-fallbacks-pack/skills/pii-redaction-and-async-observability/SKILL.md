---
name: pii-redaction-and-async-observability
description: Configure LiteLLM turn_off_message_logging or PII masking and non-blocking OpenTelemetry/Langfuse callbacks.
---
# Privacy-Safe Telemetry & Non-Blocking Proxy Callbacks

## Operational Guidance
- Set turn_off_message_logging: true (or enable Presidio/regex PII masking guardrails) for regulated workloads so LiteLLM records token usage, latency, and cost without persisting raw customer prompts.
- Verify callback batching and timeouts on observability sinks (OTel/Prometheus/ClickHouse) so a slow telemetry backend never adds latency to streaming SSE token responses.
