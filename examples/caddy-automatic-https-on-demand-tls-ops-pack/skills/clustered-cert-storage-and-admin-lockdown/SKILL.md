---
name: clustered-cert-storage-and-admin-lockdown
description: Coordinate multi-replica Caddy fleets safely behind L4 load balancers.
---
# Shared ACME Certificate Storage & Admin API Lockdown

## Operational Guidance
- Configure a shared storage module (Redis/PostgreSQL/S3 with locking) across Caddy replicas so only one node runs ACME challenges and all replicas share issued certificates.
- Keep Caddy admin API bound strictly to localhost:2019 (or Unix socket) and validate edits with caddy validate before caddy reload.
