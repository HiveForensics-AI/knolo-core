---
name: version-store-persistence-and-authz
description: Back Nessie with PostgreSQL/DynamoDB/MongoDB version stores and enforce CEL branch-level authorization.
---
# Production Version-Store Persistence & CEL Branch Governance

## Operational Guidance
- Deploy stateless Nessie servers backed by a managed transactional version store (PostgreSQL JDBC, DynamoDB, or CockroachDB) rather than in-memory or local RocksDB storage.
- Enable Nessie OIDC authentication and fine-grained CEL authorization rules so ETL service accounts can write to staging/* branches while only verified pipeline identities can merge or delete commits on main.
