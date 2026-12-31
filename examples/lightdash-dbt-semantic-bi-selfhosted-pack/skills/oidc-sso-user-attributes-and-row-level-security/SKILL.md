---
name: oidc-sso-user-attributes-and-row-level-security
description: Enforce OIDC SSO with Lightdash User Attributes for multi-tenant row-level filtering in dbt SQL.
---
# OIDC SSO & User-Attribute Row-Level Security

## Operational Guidance
- Configure Google/Okta/OIDC SSO with explicit organization/project roles (viewer, interactive_viewer, editor, admin) and disable open invite links.
- Bind Lightdash User Attributes (e.g., ${ld.attr.region} or tenant_id) inside dbt sql_filter clauses with safe default-deny fallbacks so regional teams only query authorized rows.
