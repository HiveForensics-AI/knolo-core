---
name: staging-validation-and-scoped-dns01-tokens
description: Test ACME automation against Let's Encrypt staging first and restrict DNS-01 API tokens to single zones.
---
# Staging-First ACME Validation & Scoped DNS-01 Tokens

## Operational Guidance
- Always test new Certbot/lego automation against --staging / --test-cert first to avoid triggering Let's Encrypt production duplicate-certificate or failed-validation rate limits.
- When issuing wildcard or internal-only certificates via DNS-01, scope DNS provider API tokens strictly to Zone:DNS:Edit on a dedicated _acme-challenge delegation zone (via CNAME) stored chmod 0600.
