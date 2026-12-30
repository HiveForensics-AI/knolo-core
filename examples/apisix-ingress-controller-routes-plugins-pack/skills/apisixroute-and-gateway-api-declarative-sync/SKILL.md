---
name: apisixroute-and-gateway-api-declarative-sync
description: Manage Apache APISIX routes, upstreams, and TLS certs declaratively via ApisixRoute/ApisixTls or Gateway API CRDs.
---
# Declarative ApisixRoute CRDs & Etcd-Free Standalone Sync

## Operational Guidance
- Drive Apache APISIX configuration exclusively through GitOps-managed ApisixRoute, ApisixUpstream, and ApisixTls (or Gateway API HTTPRoute) CRDs rather than mixing imperative Admin API curl writes that cause drift.
- Restrict APISIX Admin API strictly to localhost/cluster-internal controller access with rotated X-API-KEY secrets and IP allowlists.
