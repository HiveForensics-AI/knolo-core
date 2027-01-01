---
name: owners-eviction-and-xsite-replication
description: Balance HA durability with memory caps and replicate across regions via RELAY2.
---
# Cache Owners, Bounded Memory & Cross-Site (XSite) Sync

## Operational Guidance
- Set owners=2 (or 3) with explicit memory max-size and max-count eviction bounds on every distributed cache configuration.
- Configure XSite backup strategies (ASYNC for WAN latency tolerance, SYNC for strict RPO) with state-transfer verification and take-offline thresholds.
