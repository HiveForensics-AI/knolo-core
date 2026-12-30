---
name: principal-and-catalog-role-rbac
description: Separate Polaris Principal Roles from Catalog Roles for auditable least-privilege multi-team Iceberg access.
---
# Two-Layer Principal-Role & Catalog-Role RBAC Hygiene

## Operational Guidance
- Model teams as Polaris Principal Roles and grant namespace/table privileges (TABLE_READ_DATA, TABLE_WRITE_DATA, NAMESPACE_CREATE) to Catalog Roles so onboarding or revoking an engineer requires one role assignment change.
- Rotate OAuth2 client credentials for automated ETL principals regularly and disable root/service-admin credentials from routine BI query paths.
