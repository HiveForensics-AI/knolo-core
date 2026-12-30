---
name: oidc-sso-and-collection-permissions
description: Authenticate Outline strictly through corporate OIDC/SAML SSO with group-mapped Collection permissions.
---
# OIDC/SAML SSO Hardening & Least-Privilege Collections

## Operational Guidance
- Configure Outline with corporate OIDC (Kanidm/Keycloak/Okta/Google) and explicit ALLOWED_DOMAINS while keeping SECRET_KEY and UTILS_SECRET high-entropy and immutable in a secrets manager.
- Restrict public link sharing at the workspace level for internal engineering wikis and manage Collection access via synced user Groups rather than ad-hoc individual invites.
