---
name: scheduler-config-sync-and-ha-redis-state
description: Back multi-node BunkerWeb clusters with shared MariaDB/PostgreSQL and Redis state for consistent bans and certs.
---
# Multi-Node BunkerWeb Scheduler, Shared DB & Redis Ban Sync

## Operational Guidance
- Deploy BunkerWeb Scheduler with a shared database and Redis backend so ACME Let's Encrypt renewals, CrowdSec decisions, and rate-limit counters stay synchronized across all edge instances.
- Pin immutable container tags for bunkerweb and scheduler images, and validate generated NGINX configs in staging before promoting custom server-http snippets.
