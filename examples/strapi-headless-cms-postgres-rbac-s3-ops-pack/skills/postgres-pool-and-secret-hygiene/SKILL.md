---
name: postgres-pool-and-secret-hygiene
description: Move off SQLite cleanly and rotate Strapi signing keys safely without invalidating active deployments unintentionally.
---
# PostgreSQL Connection Pooling & Mandatory Secret Keys

## Operational Guidance
- Run Strapi in production exclusively on PostgreSQL/MySQL with explicit pool min/max bounds and unique high-entropy APP_KEYS, API_TOKEN_SALT, ADMIN_JWT_SECRET, and TRANSFER_TOKEN_SALT.
- Disable public /documentation Swagger exposure and strict-scope Strapi REST/GraphQL public role permissions to explicit read-only endpoints.
