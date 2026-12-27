---
name: weaviate-native-multi-tenancy-and-offloading
description: Scale SaaS tenants cleanly in Weaviate by enabling native multi-tenancy shards and offloading inactive tenants to COLD/FROZEN storage.
---
# Weaviate Multi-Tenancy & Shard Lifecycle

## Tenant Isolation Rules
- Enable native **Multi-Tenancy** (`multiTenancyConfig.enabled: true`) in `weaviate` rather than stuffing thousands of SaaS tenants into one collection with a `tenant_id` filter—native tenant shards isolate data physically, speed filtered HNSW traversal, and make GDPR tenant deletion instant.
- Transition inactive tenants to `INACTIVE` / `OFFLOADED` (`COLD`/`FROZEN`) so only active tenants consume HNSW RAM.
- Never create thousands of separate collections (classes) in one cluster—cluster schema metadata scales poorly compared to native multi-tenant shards.
