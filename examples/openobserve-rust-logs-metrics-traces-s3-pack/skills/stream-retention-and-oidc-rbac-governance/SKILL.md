---
name: stream-retention-and-oidc-rbac-governance
description: Set explicit per-stream retention days, OIDC SSO groups, and alert destinations in OpenObserve.
---
# Per-Stream Retention Lifecycles & OIDC Access Controls

## Operational Guidance
- Configure explicit per-stream data_retention policies (e.g., 14 days for debug logs, 90-365 days for security audit streams) alongside S3 lifecycle hygiene to keep storage spend predictable.
- Protect OpenObserve UI and ingest endpoints with scoped organization tokens and OIDC SSO role mappings rather than sharing root credentials across Fluent Bit/OTel collectors.
