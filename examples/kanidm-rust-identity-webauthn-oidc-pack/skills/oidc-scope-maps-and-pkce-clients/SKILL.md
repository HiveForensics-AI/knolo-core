---
name: oidc-scope-maps-and-pkce-clients
description: Configure Kanidm OAuth2/OIDC clients with strict PKCE, explicit origin URLs, and group-scoped claim maps.
---
# Strict OAuth2/OIDC Scope Maps & PKCE Client Hardening

## Operational Guidance
- Attach explicit kanidm system oauth2 update-scope-map rules mapping specific Kanidm security groups to minimal OIDC scopes (openid, email, groups) rather than exposing global directory membership to every app.
- Use public PKCE or confidential basic-auth OAuth2 clients with exact HTTPS redirect URIs and disable legacy insecure SHA-1 or non-PKCE compatibility toggles unless an audited legacy app strictly requires them.
