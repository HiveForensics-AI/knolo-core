---
name: identity-schema-versioning-and-migrations
description: Version Ory Kratos JSON identity schemas immutably and run kratos migrate sql before rolling deployments.
---
# Immutable Kratos Identity Schemas & Safe SQL Migrations

## Operational Guidance
- Publish new identity schema versions under distinct schema_id entries instead of mutating active JSON schemas in place, so existing trait payloads remain valid while progressive migration jobs backfill traits.
- Execute kratos migrate sql -e --yes in an init Job before scaling Kratos pods and pin secrets.cookie and secrets.cipher arrays with explicit rotation order (newest first, legacy keys retained for decryption).
