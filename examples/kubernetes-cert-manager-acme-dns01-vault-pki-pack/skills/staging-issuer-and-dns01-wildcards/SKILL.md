---
name: staging-issuer-and-dns01-wildcards
description: Avoid Let's Encrypt production rate-limit lockouts and issue internal/wildcard certificates cleanly.
---
# ACME Staging Dry-Runs & Scoped DNS-01 Credentials

## Operational Guidance
- Always test new Ingress/Gateway certificate flows against letsencrypt-staging first before switching annotations to letsencrypt-prod.
- Scope DNS-01 solver IAM/API tokens strictly to the dedicated _acme-challenge delegation zone rather than granting full root DNS write permissions.
