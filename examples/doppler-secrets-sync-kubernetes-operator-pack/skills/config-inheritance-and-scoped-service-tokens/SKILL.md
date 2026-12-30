---
name: config-inheritance-and-scoped-service-tokens
description: Structure Doppler dev/stg/prd root configs with branch inheritance and narrow read-only Service Tokens.
---
# Doppler Config Inheritance & Scoped Service-Token Hygiene

## Operational Guidance
- Keep shared defaults in Doppler root environment configs (dev, stg, prd) and use branch configs strictly for per-region or per-developer overrides, avoiding duplicated secrets across parallel projects.
- Issue dedicated read-only Doppler Service Tokens (or OIDC Service Accounts with short-lived tokens) scoped to exactly one project + config per microservice, rotating tokens immediately on CI runner compromise.
