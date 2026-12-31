---
name: external-oidc-idp-and-spaces-quotas
description: Connect oCIS to an external OIDC IdP (Keycloak/Authentik/Authelia) and enforce Project Spaces quotas.
---
# External OIDC Integration & Project Spaces Governance

## Operational Guidance
- Switch production oCIS deployments from the built-in LibreGraph IdP to your corporate OIDC IdP (PROXY_OIDC_ISSUER) with explicit role claim mapping and auto-provisioning.
- Organize team storage into Project Spaces with default quotas and version-history retention limits so individual user offboarding never orphans shared team files.
