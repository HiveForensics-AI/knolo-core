---
name: planetscale-passwords-sharding-and-backups
description: Prepare PlanetScale keyspaces for horizontal Vitess sharding and keep credentials secure with narrow branch passwords and verified backup policies.
---
# Security, Sharding Readiness & Backups

## Operations
- Mint separate **branch-scoped passwords** with minimal roles (`reader` for BI, `writer` for app services, never `admin` in runtime apps) and rotate them without downtime by creating a second password before revoking the first.
- When planning horizontal sharding across Vitess keyspaces, include the sharding column (`tenant_id` / `org_id`) in composite primary/unique keys and `WHERE` predicates up front so queries route to a single shard.
- Configure automated daily/12-hour **Backups** into your own S3/GCS bucket for independent off-platform retention and compliance.
