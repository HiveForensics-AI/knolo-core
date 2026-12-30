---
name: postgres-drizzle-migrations-and-hooks
description: Disable push in production PostgreSQL and pass req through Payload hooks to preserve ACID transactions.
---
# Versioned Postgres Migrations & Transaction-Safe Hooks

## Operational Guidance
- Disable automatic Drizzle schema push (push: false) in production Payload CMS deployments and generate explicit versioned migrations via payload migrate:create / payload migrate in CI before rolling pods.
- Always forward the req object inside nested Local API calls within beforeChange/afterChange hooks so database writes participate in the same PostgreSQL transaction and avoid connection-pool deadlocks.
