---
name: authenticated-shape-proxy-and-where-scoping
description: Front ElectricSQL HTTP Shape endpoints with an auth proxy that injects verified tenant WHERE filters.
---
# Authenticated Shape Proxy & Tenant WHERE-Clause Isolation

## Operational Guidance
- Never expose ElectricSQL's raw /v1/shape endpoint directly to untrusted browsers; route requests through your API gateway/proxy which verifies session JWTs and injects server-authoritative table and where clauses (tenant_id = $1).
- Keep Shape WHERE predicates simple and indexed so Electric can evaluate row membership efficiently and share hot CDN-cached chunks across users in the same tenant.
