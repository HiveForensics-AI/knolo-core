---
name: proxy-topology-and-client-timeouts
description: Route database, Redis, and upstream HTTP test traffic through Toxiproxy to verify every client timeout.
---
# Deterministic Proxy Topologies & Client Timeout Verification

## Operational Guidance
- Insert Toxiproxy between application services and every critical TCP dependency (PostgreSQL, Redis, gRPC, payment HTTP gateways) in staging/CI so resilience tests exercise real socket behavior rather than in-memory mocks.
- Inject a timeout toxic (timeout=0, hanging sockets open without RST) to prove every HTTP and DB driver enforces finite connect, read, and total request deadlines without exhausting thread/goroutine pools.
