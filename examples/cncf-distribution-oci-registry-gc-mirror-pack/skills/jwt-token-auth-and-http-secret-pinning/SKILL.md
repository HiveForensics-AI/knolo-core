---
name: jwt-token-auth-and-http-secret-pinning
description: Pin REGISTRY_HTTP_SECRET across multi-replica pods and enforce scoped RS256 token authentication.
---
# Multi-Replica HTTP Secret Pinning & Scoped Token Auth

## Operational Guidance
- Set an identical high-entropy REGISTRY_HTTP_SECRET across all horizontally scaled Distribution replicas; otherwise chunked blob uploads fail with 400/404 when requests land on different pods.
- Front production registries with JWT token authentication (auth.token.realm/service/issuer/rootcertbundle) granting push scope exclusively to CI build identities and pull-only scope to cluster nodes.
