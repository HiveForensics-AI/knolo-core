---
name: oidc-pkce-and-token-lifetime-hardening
description: Prevent authorization code interception and limit stolen-token blast radius.
---
# OIDC PKCE Enforcement & Short Access Token Lifetimes

## Operational Guidance
- Mandate S256 PKCE on all public SPA/mobile clients in Keycloak, disable implicit/password grants, and keep access token lifespans to 5–15 minutes with rotating refresh tokens.
- Separate the master admin realm from application realms and restrict /admin endpoints to internal VPN or mTLS ingress rules.
