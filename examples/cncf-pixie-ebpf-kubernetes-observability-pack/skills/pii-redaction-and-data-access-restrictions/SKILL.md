---
name: pii-redaction-and-data-access-restrictions
description: Enable Pixie Data Access Restricted mode when inspecting production clusters carrying regulated payloads.
---
# Restricted Data-Access Mode & PII Redaction Guardrails

## Operational Guidance
- Deploy Pixie Vizier with --data_access=Restricted in regulated production clusters so HTTP bodies, SQL query literals, and TLS-traced payloads are redacted at capture time while preserving latency, error-rate, and DNS metrics.
- Scope Pixie Cloud / self-hosted Cloud access via OIDC SSO and audit custom PxL script permissions.
