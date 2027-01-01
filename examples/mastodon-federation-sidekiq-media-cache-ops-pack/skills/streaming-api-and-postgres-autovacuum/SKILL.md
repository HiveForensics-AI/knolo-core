---
name: streaming-api-and-postgres-autovacuum
description: Keep live WebSocket feeds stable and prevent high-churn status tables from bloating.
---
# Node Streaming Service & PostgreSQL Autovacuum Tuning

## Operational Guidance
- Scale mastodon-streaming workers via STREAMING_CLUSTER_NUM with PgBouncer session/dedicated connection limits and healthcheck /api/v1/streaming/health.
- Tune PostgreSQL autovacuum_vacuum_scale_factor down on high-churn tables (statuses, home_feed, markers) and back up .env.production alongside pg_dump.
