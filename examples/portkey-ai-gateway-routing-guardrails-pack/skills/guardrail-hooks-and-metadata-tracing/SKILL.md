---
name: guardrail-hooks-and-metadata-tracing
description: Attach Portkey before/after request guardrails and structured trace metadata for cost and quality audits.
---
# Pre/Post Guardrail Hooks & Structured Cost Attribution

## Operational Guidance
- Attach lightweight before_request guardrails (PII redaction, prompt-length cap) and after_request JSON schema validators with explicit deny vs fallback actions so invalid structured outputs auto-retry cleanly.
- Pass x-portkey-trace-id and x-portkey-metadata (environment, feature, customer_tier) on every request to attribute token spend accurately and debug latency spikes end to end.
