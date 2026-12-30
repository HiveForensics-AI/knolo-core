---
name: scoped-api-tokens-and-rq-webhooks
description: Issue least-privilege read-only NetBox API tokens for IaC consumers and scale RQ workers for webhooks/reports.
---
# Least-Privilege API Tokens & Reliable RQ Webhook Workers

## Operational Guidance
- Create dedicated NetBox service users with granular ObjectPermissions (read-only on ipam.prefix / dcim.device for CI inventory lookups; write-scoped strictly to specific VRFs for IPAM allocators) and set token expiration dates.
- Run dedicated netbox-worker (Redis RQ) and netbox-housekeeping replicas alongside Gunicorn/Granian web pods so webhook deliveries, custom validation scripts, and changelog pruning never block interactive UI requests.
