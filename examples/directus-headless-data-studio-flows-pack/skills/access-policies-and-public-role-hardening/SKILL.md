---
name: access-policies-and-public-role-hardening
description: Enforce explicit row-level Access Policies in Directus and keep the Public role strictly least-privilege.
---
# Granular Access Policies & Row-Level Permission Guardrails

## Operational Guidance
- Keep Directus Public role permissions closed by default and grant explicit collection, field, and item-level filter rules ($CURRENT_USER, status=_eq published) on scoped Access Policies rather than exposing raw internal tables.
- Disable unrestricted static admin tokens in frontend clients; issue short-lived refreshable JWT sessions or narrowly scoped service-account tokens restricted to specific collections.
