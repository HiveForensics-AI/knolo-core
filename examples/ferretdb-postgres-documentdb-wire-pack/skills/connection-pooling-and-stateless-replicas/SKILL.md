---
name: connection-pooling-and-stateless-replicas
description: Scale stateless FerretDB proxy pods behind TCP load balancers while bounding PostgreSQL backend pools.
---
# Stateless FerretDB Scaling & PostgreSQL Pool Guardrails

## Operational Guidance
- Run multiple stateless FerretDB replicas behind a TCP/TLS load balancer with bounded PostgreSQL pool parameters so sudden application client fanout never exhausts PostgreSQL max_connections.
- Disable FerretDB telemetry explicitly (--telemetry=disable) in air-gapped or regulated clusters and enforce SCRAM authentication plus TLS on both client and PostgreSQL legs.
