---
name: private-networking-and-ipv6-binding
description: Route service-to-service and database traffic over Railway private IPv6 DNS to cut public egress fees and exposure.
---
# Railway .railway.internal IPv6 Private Mesh & Egress Savings

## Private Service-to-Service Networking
- Bind internal HTTP/gRPC servers on `::` (dual-stack IPv6/IPv4) so services reachable via `*.railway.internal` on `railway` accept internal mesh connections without exposing public proxy endpoints.
- Point `DATABASE_URL` and `REDIS_URL` to private internal hostnames (e.g. `postgres.railway.internal`) instead of public TCP proxy URLs to eliminate public egress billing and shrink attack surface.
