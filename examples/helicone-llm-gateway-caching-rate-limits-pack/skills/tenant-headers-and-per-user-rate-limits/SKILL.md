---
name: tenant-headers-and-per-user-rate-limits
description: Pass Helicone-User-Id and custom property headers to enforce per-tenant cost caps and rate limits.
---
# Tenant Attribution Headers & Per-User Cost Guardrails

## Operational Guidance
- Inject Helicone-User-Id, Helicone-Property-Environment, and Helicone-Property-Workflow server-side on every LLM request so spend dashboards and anomaly alerts break down accurately by tenant and feature.
- Attach Helicone-RateLimit-Policy headers (requests or USD cost per window by user/property) to stop runaway agent loops from draining upstream provider balances.
