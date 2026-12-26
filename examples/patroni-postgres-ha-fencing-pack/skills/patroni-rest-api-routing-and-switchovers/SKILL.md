---
name: patroni-rest-api-routing-and-switchovers
description: Route read/write traffic cleanly via Patroni REST probes and execute zero-drama maintenance switchovers without leaving pause mode active.
---
# Traffic Routing & Planned Maintenance Switchovers

## Operational Discipline
- Point write load balancers at Patroni's `GET /primary` (returns HTTP 200 only on the active leader) and read pools at `GET /replica?lag=10MB` so lagging standbys drain cleanly.
- Perform kernel or PostgreSQL minor upgrades by upgrading replicas first, running `patronictl switchover --candidate <node>`, then upgrading the old primary.
- Alert immediately if `patronictl pause` remains active longer than a maintenance window because automated failover is completely disabled while paused.
