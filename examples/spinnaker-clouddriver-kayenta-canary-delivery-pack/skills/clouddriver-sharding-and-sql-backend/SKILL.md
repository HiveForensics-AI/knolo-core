---
name: clouddriver-sharding-and-sql-backend
description: Prevent Spinnaker Clouddriver caching lag across large multi-cluster Kubernetes footprints.
---
# Clouddriver Account Sharding & SQL Backend Tuning

## Operational Guidance
- Move Clouddriver and Orca from Redis to SQL (MySQL/PostgreSQL) backends and split Clouddriver into caching, rw, and ro-deck pods to isolate API latency.
- Scope Kubernetes service accounts per Clouddriver provider using explicit namespaces or omitKinds instead of cluster-wide wildcard watches.
