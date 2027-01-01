---
name: rbac-scoping-and-encrypted-db-backups
description: Isolate environment access by team and back up Portainer state before upgrades.
---
# Least-Privilege Team RBAC & Automated BoltDB Backups

## Operational Guidance
- Assign developers Standard User or Read-Only roles scoped strictly to non-production environments, reserving Endpoint Administrator for platform SREs.
- Enable scheduled password-protected Portainer backups (exporting portainer.db and TLS certs) to S3/off-host storage before every Portainer container upgrade.
