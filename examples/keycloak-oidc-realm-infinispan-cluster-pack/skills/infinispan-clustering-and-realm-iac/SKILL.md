---
name: infinispan-clustering-and-realm-iac
description: Scale authentication horizontally without sticky-session fragility.
---
# Quarkus Optimized Builds & Infinispan Distributed Caching

## Operational Guidance
- Pre-build Keycloak images with kc.sh build --db=postgres --cache=ispn --cache-stack=jdbc-ping (or kubernetes) to cut cold start times and prevent split-brain session caches.
- Version realm configurations declaratively via Terraform or keycloak-config-cli rather than manual console clicks.
