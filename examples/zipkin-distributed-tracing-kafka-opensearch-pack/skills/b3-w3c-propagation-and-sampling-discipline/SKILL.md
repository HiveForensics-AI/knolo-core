---
name: b3-w3c-propagation-and-sampling-discipline
description: Ensure trace continuity across polyglot microservices without overwhelming collector budgets.
---
# B3 & W3C TraceContext Propagation & Smart Sampling

## Operational Guidance
- Configure SDKs to accept and propagate both W3C traceparent and Zipkin B3 single-header (b3) across service boundaries during migrations.
- Use deterministic head-based sampling (e.g., 1-5%) plus debug/error overrides on critical checkout or auth endpoints.
