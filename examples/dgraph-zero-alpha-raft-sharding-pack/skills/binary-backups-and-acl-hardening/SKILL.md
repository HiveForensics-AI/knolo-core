---
name: binary-backups-and-acl-hardening
description: Schedule Dgraph incremental binary backups to S3 and enforce ACL/whitelist rules on admin endpoints.
---
# Incremental Binary Backups & Admin Endpoint Isolation

## Operational Guidance
- Schedule automated full-plus-incremental Dgraph backups to S3/MinIO via /admin GraphQL mutations and test restore into a scratch cluster before major schema or Dgraph version upgrades.
- Restrict Dgraph /admin and /alter endpoints via --security whitelist and mTLS so application services can execute read/mutate queries without holding schema-alteration or drop-all privileges.
