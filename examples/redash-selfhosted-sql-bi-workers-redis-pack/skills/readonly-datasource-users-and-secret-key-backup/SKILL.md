---
name: readonly-datasource-users-and-secret-key-backup
description: Back up REDASH_SECRET_KEY + REDASH_COOKIE_SECRET alongside PostgreSQL and enforce read-only warehouse roles.
---
# Secret Key Custody & Strict Read-Only Data Sources

## Operational Guidance
- Store REDASH_SECRET_KEY (which encrypts all stored data source credentials in PostgreSQL) and REDASH_COOKIE_SECRET in an immutable secret vault; losing REDASH_SECRET_KEY renders restored database backups unable to decrypt data sources.
- Create dedicated read-only database users with statement_timeout limits for every Redash Data Source so an accidental Cartesian join cannot lock production tables.
