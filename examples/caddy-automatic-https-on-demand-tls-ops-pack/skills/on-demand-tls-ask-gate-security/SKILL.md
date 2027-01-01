---
name: on-demand-tls-ask-gate-security
description: Serve thousands of custom SaaS domains without exposing ACME DoS vectors.
---
# On-Demand TLS Ask-Endpoint Verification & Rate Caps

## Operational Guidance
- Always configure Caddy on_demand_tls with an internal ask HTTP endpoint that validates the SNI hostname against an allowlisted tenant database before triggering ACME issuance.
- Enforce strict timeouts and TLS handshake rate limits on the ask service so random subdomain scans cannot exhaust Let's Encrypt quotas.
