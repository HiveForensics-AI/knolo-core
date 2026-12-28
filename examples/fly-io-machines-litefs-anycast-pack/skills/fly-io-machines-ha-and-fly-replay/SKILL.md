---
name: fly-io-machines-ha-and-fly-replay
description: Run zero-downtime edge apps on Fly.io with >=2 Machines per primary region, health checks, and fly-replay HTTP header write forwarding.
---
# Fly.io Machines HA & Multi-Region Routing

## Edge Architecture
- Run at least **2 Fly Machines** on separate physical hosts in your primary region (with explicit `[[http_service.checks]]` health probes and `min_machines_running = 1` or `2`) so host hardware maintenance or `fly deploy` rolling updates never cause downtime.
- For multi-region read-replica apps (`litefs` SQLite or Postgres read replicas), serve `GET` requests locally in the nearest edge region (`FLY_REGION`) and return `Fly-Replay: region=<primary_region>` on `POST`/`PUT`/`DELETE` mutations so Fly Proxy transparently replays writes to the primary region without client retries.
- Use `auto_stop_machines = 'suspend'` (or `'stop'`) on staging/low-traffic apps while keeping `min_machines_running >= 2` on latency-sensitive production APIs.
