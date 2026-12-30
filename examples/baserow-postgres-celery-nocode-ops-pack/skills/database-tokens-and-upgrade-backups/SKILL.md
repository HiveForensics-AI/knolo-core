---
name: database-tokens-and-upgrade-backups
description: Scope Baserow Database Tokens per table/operation and snapshot PostgreSQL before schema-migrating upgrades.
---
# Table-Scoped Database Tokens & Safe Minor-Version Upgrades

## Operational Guidance
- Issue Baserow Database Tokens scoped strictly to individual tables and exact Create/Read/Update/Delete permissions for external scripts rather than reusing user JWTs.
- Take a verified PostgreSQL backup before every Baserow upgrade because Baserow maintains dynamic user-created schema tables whose migrations must complete atomically.
