---
name: stolon-proxy-routing-and-pgbouncer
description: Route application writes transparently to the current primary while pooling high connection counts.
---
# Stolon Proxy Primary Routing & PgBouncer Pairing

## Operational Guidance
- Point PgBouncer (transaction pooling) at Stolon Proxy rather than individual Keeper pod IPs so failovers sever stale primary sockets immediately.
- Configure proxyTimeout and keepalive parameters so applications reconnect within seconds after a primary promotion.
