---
name: schema-snapshots-and-gitops-promotion
description: Capture Directus schema diffs with directus schema snapshot and promote cleanly across staging and prod.
---
# Declarative Directus Schema Snapshots & CI Promotion

## Operational Guidance
- Export collection, field, and relation definitions with directus schema snapshot --yes schema.yaml and apply them in staging/prod CI via directus schema apply --yes so database schemas never drift from manual admin clicks.
- Keep DB_CLIENT pointed at managed PostgreSQL with bounded pool limits (DB_POOL__MAX) and pair multi-replica Directus pods with shared Redis (CACHE_STORE=redis, SYNCHRONIZATION_STORE=redis).
