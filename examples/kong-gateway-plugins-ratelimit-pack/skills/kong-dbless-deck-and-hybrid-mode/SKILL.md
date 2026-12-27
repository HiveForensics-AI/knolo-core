---
name: kong-dbless-deck-and-hybrid-mode
description: Operate Kong API Gateway safely at scale using DB-less or Hybrid mode, declarative decK GitOps validation, and locked-down Admin APIs.
---
# Kong DB-less / Hybrid Mode & decK GitOps

## Control-Plane Discipline
- Run `kong` data planes in **DB-less** or **Hybrid mode** (control plane separated from data planes) so a PostgreSQL outage never takes down live API proxy routing.
- Manage all Services, Routes, Upstreams, and Plugins declaratively in Git via `deck gateway validate` and `deck gateway diff` in CI before running `deck gateway sync`.
- Never expose the Kong Admin API (`:8001` / `:8444`) on public interfaces—bind to loopback/private management subnet with mTLS or RBAC.
