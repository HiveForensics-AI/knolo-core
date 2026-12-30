---
name: replica-load-balancing-and-ban-time
description: Configure PgCat primary_reads_enabled, load_balancing_mode, and healthcheck ban_time for replica failover.
---
# Read-Replica Load Balancing & Automatic Health-Check Banning

## Operational Guidance
- Set load_balancing_mode to least_outstanding_connections (or loc) with query_parser_enabled=true and explicit ban_time / healthcheck_timeout so PgCat automatically routes read-only SELECTs across healthy replicas and bans lagging or failed nodes within seconds.
- Use primary_reads_enabled=false on heavy analytical pools when protecting primary CPU, or true as a last-resort fallback so brief replica maintenance does not cause HTTP 503 errors.
