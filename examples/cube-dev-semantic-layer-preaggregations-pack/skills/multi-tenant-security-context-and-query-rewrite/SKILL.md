---
name: multi-tenant-security-context-and-query-rewrite
description: Enforce mandatory tenant filters inside Cube queryRewrite using verified JWT securityContext claims.
---
# Mandatory Multi-Tenant queryRewrite & Context Isolation

## Operational Guidance
- Validate signed JWTs in checkAuth and inject mandatory tenant_id filters inside queryRewrite (throwing an error if securityContext.tenantId is missing) so no API or BI caller can query cross-tenant rows.
- Set contextToAppId cleanly when tenants have distinct schemas or pre-aggregation partitions so Cube Store caches remain strictly segregated per tenant.
