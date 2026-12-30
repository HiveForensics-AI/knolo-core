---
name: postgres-backend-and-automated-backups
description: Back production LLDAP instances with PostgreSQL instead of embedded SQLite and schedule verified backups.
---
# PostgreSQL Persistence & Directory Backup Verification

## Operational Guidance
- Point production LLDAP deployments at managed PostgreSQL (LLDAP_DATABASE_URL=postgres://...) instead of local SQLite so directory backups, PITR, and multi-host failover integrate cleanly with standard database ops.
- Restrict access to the LLDAP Web UI (port 17170) behind an authenticated VPN or zero-trust proxy (Pomerium/Tailscale) because it serves administrative user and group management.
