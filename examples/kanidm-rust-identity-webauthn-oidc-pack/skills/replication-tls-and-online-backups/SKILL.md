---
name: replication-tls-and-online-backups
description: Run Kanidm supplier/consumer replication over mutual TLS and automate verified online SQLite backups.
---
# Kanidm Supplier/Consumer Replication & Online Backup Drills

## Operational Guidance
- Configure Kanidm supplier-to-consumer replication over dedicated mutual TLS ports with automated Let's Encrypt or internal PKI cert renewal so regional auth reads stay fast and resilient.
- Enable Kanidm built-in online_backup schedules writing compressed snapshots off-host and periodically verify recovery on an isolated staging container before upgrading major Kanidm releases.
