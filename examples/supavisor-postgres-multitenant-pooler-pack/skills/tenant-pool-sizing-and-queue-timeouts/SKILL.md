---
name: tenant-pool-sizing-and-queue-timeouts
description: Bound default_pool_size, max_client_conn, and checkout timeouts per Supavisor tenant to stop connection storms.
---
# Per-Tenant Pool Sizing & Connection-Storm Guardrails

## Operational Guidance
- Keep sum(default_pool_size) across active tenants comfortably below PostgreSQL max_connections minus superuser/replication slots so noisy tenants cannot lock out maintenance or failover probes.
- Configure bounded checkout and idle client timeouts in Supavisor tenant definitions so leaked serverless sockets fail fast with clear telemetry instead of stalling queue waiters indefinitely.
