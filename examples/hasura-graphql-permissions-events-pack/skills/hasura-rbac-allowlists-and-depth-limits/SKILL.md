---
name: hasura-rbac-allowlists-and-depth-limits
description: Lock down Hasura GraphQL endpoints in production using explicit row/column permissions, allowlists, disabled introspection, and query depth caps.
---
# Hasura Authorization & Attack-Surface Hardening

## Security Invariants
- Never ship `HASURA_GRAPHQL_ADMIN_SECRET` to browsers or mobile apps; authenticate users with signed JWTs (`https://hasura.io/jwt/claims`) or auth webhooks resolving `X-Hasura-Role` and `X-Hasura-User-Id`.
- Define explicit per-role row filters (`{ "tenant_id": { "_eq": "X-Hasura-Tenant-Id" } }`) and explicit column subsets (never `select all` on tables containing password hashes, tokens, or PII) in `hasura` metadata.
- In production, disable console (`HASURA_GRAPHQL_ENABLE_CONSOLE=false`), disable dev-mode/introspection for unprivileged roles, and enable Allowlists plus query depth/root-field limits to prevent nested DoS queries.
