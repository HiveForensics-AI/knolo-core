---
name: kv-store-ha-and-rbac-scoping
description: Run lakeFS stateless servers over PostgreSQL/DynamoDB KV stores with least-privilege repository RBAC.
---
# Stateless lakeFS HA Deployment & Repository RBAC Hygiene

## Operational Guidance
- Deploy multiple stateless lakeFS replicas backed by PostgreSQL or DynamoDB KV storage with AWS IAM/STS temporary credentials or presigned URL direct-to-S3 mode so data bytes bypass the lakeFS server on large reads/writes.
- Scope lakeFS access keys via RBAC policies to specific repositories and branch prefixes (read-only on main, read-write on ingest/*) so accidental scripts cannot mutate production data.
