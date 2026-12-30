---
name: jwks-cert-rotation-and-ha-persistence
description: Rotate Casdoor JWT signing certificates cleanly and back stateless Casdoor pods with PostgreSQL + Redis.
---
# Zero-Downtime JWKS Rotation & Stateless HA Persistence

## Operational Guidance
- Deploy multiple Casdoor replicas behind a TLS reverse proxy backed by managed PostgreSQL and Redis session cache so rolling restarts never invalidate in-flight OAuth authorization codes.
- Schedule planned certificate rotation by provisioning a new Casdoor Cert, verifying /.well-known/jwks publishes both active and successor keys, switching Applications over, and retiring the old key only after max token TTL.
