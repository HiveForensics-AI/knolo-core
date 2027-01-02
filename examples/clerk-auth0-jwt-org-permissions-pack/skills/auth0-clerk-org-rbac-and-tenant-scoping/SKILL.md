---
name: auth0-clerk-org-rbac-and-tenant-scoping
description: Prevent cross-tenant escalation in Clerk/Auth0 B2B apps by verifying org_id and permissions strictly from signed JWT claims rather than client headers.
---
# Multi-Tenant Organization RBAC

## Tenant Isolation
- Extract `org_id` and `org_role` / `permissions` strictly from the verified JWT payload—never trust a client-supplied `X-Org-Id` header without verifying membership against the token or server DB.
- Keep access/session token lifetimes short (60s in Clerk, 5–15m in Auth0 with Refresh Token Rotation) so role downgrades and org removals propagate rapidly.
- For high-sensitivity actions (billing changes, API key creation, org deletion), re-check current membership/role against your primary database or require step-up MFA (`amr` claim).
