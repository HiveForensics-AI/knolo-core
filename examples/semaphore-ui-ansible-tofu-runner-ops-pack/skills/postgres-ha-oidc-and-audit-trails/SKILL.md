---
name: postgres-ha-oidc-and-audit-trails
description: Back Semaphore UI with PostgreSQL, enforce OIDC/LDAP SSO, and retain task execution logs for compliance.
---
# PostgreSQL Persistence, OIDC SSO & Auditable Run Histories

## Operational Guidance
- Use managed PostgreSQL (SEMAPHORE_DB_DIALECT=postgres) rather than BoltDB/SQLite for reliable backups and concurrent task logging, and authenticate operators via OIDC/LDAP with per-project RBAC.
- Configure Slack/Telegram/Webhook task notifications on failure and alert on scheduled playbook drift runs so failed patching or certificate sync jobs surface immediately.
