---
name: metabase-app-db-postgres-and-upgrades
description: Operate Metabase upgrades safely by migrating off H2 onto PostgreSQL, backing up before version bumps, and pinning MB_ENCRYPTION_SECRET_KEY.
---
# Application DB & Safe Upgrades

## Operational Hygiene
- Never run production Metabase on the default embedded H2 file database; use managed PostgreSQL (`MB_DB_TYPE=postgres`) with daily automated backups.
- Set an explicit `MB_ENCRYPTION_SECRET_KEY` from Secrets Manager so stored warehouse credentials and SMTP passwords are encrypted at rest in the application database.
- Always take a PostgreSQL snapshot of the Metabase application DB before upgrading Metabase versions (schema migrations are one-way) and never skip major version hops without checking release notes.
