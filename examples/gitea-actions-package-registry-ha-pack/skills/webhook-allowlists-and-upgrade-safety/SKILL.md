---
name: webhook-allowlists-and-upgrade-safety
description: Restrict Gitea webhook outbound hosts with ALLOWED_HOST_LIST and test database migrations before upgrades.
---
# Webhook SSRF Protection & Pre-Upgrade Migration Hygiene

## Operational Guidance
- Set [webhook] ALLOWED_HOST_LIST explicitly (avoiding wildcard * or internal loopback/private CIDRs) in Gitea app.ini so repository maintainers cannot abuse webhooks for internal network SSRF.
- Always snapshot PostgreSQL and run gitea doctor check before and after minor/major version upgrades to catch hook mismatches or broken repository indexes early.
