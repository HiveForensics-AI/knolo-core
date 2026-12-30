---
name: accessories-hooks-and-instant-rollback
description: Keep stateful Kamal accessories decoupled from app deploys and test kamal rollback release SHA discipline.
---
# Accessory Isolation, Deploy Locks & Instant Rollbacks

## Operational Guidance
- Treat stateful databases/Redis defined under Kamal accessories as independently managed lifecycles (with explicit host volumes and off-host backups) so routine kamal deploy app pushes never restart databases.
- Tag images with immutable git SHAs, retain the last 5 containers (retain_containers: 5), and verify kamal rollback <sha> works cleanly alongside backward-compatible expand-contract database migrations.
