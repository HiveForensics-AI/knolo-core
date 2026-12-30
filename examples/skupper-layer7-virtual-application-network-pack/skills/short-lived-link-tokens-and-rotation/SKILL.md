---
name: short-lived-link-tokens-and-rotation
description: Issue single-use, short-TTL Skupper link tokens and rotate site mTLS certificates automatically.
---
# Single-Use Link Token Hygiene & Link Cost Routing

## Operational Guidance
- Generate Skupper link tokens with strict --uses 1 and short --expiry (for example 15m) when onboarding a new site, and never commit raw Skupper token YAML files into Git repositories.
- Assign explicit link costs across multi-site Skupper meshes so requests prefer local-region service instances first and traverse higher-cost inter-cloud links only during failover or overflow.
