---
name: read-write-port-isolation-and-batching
description: Keep Ory Keto write API strictly internal while scaling stateless read-API replicas with batch check calls.
---
# Read/Write API Isolation & Batch Permission Checks

## Operational Guidance
- Expose Ory Keto Read API (gRPC/HTTP 4466) only to authenticated internal services and lock Write API (4467) behind strict NetworkPolicies so only trusted domain-mutation services can create or delete relation tuples.
- Use Keto BatchCheck gRPC endpoints when authorizing paginated UI lists (for example 50 documents per page) instead of issuing 50 sequential HTTP round-trips.
