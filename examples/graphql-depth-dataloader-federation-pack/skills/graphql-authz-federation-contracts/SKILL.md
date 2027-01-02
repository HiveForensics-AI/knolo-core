---
name: graphql-authz-federation-contracts
description: Enforcing domain-layer authorization across resolvers, avoiding partial error leaks, and running rover/schema composition checks.
---

# GraphQL Field-Level Authorization & Federation Subgraph Contracts

## Defense-in-Depth & Schema Governance
- Perform authorization in the shared business/domain layer (not only on root Query fields) so nested object paths cannot bypass access control, and mask internal stack traces in production error formatters.
- Gate subgraph deployments with automated composition and client-operation usage checks so deprecated fields are never dropped while active clients still query them.
