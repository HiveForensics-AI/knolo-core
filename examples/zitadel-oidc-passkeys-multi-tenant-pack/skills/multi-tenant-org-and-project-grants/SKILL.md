---
name: multi-tenant-org-and-project-grants
description: Isolate customer organizations in ZITADEL using project grants, domain verification, and scoped OIDC role claims.
---
# ZITADEL Organization Isolation & Project Role Grants

## Operational Guidance
- Model each B2B customer as a separate ZITADEL Organization and expose shared SaaS applications via explicit Project Grants with restricted role subsets rather than mixing all tenants inside the default org.
- Enable `assert_roles_on_authentication` on OIDC applications and request `urn:zitadel:iam:org:project:roles` scopes so users without an explicit project grant are rejected at the IdP before receiving an access token.
