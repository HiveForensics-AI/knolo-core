---
name: hot-rod-tls-rbac-and-metrics
description: Authenticate Hot Rod and REST clients cleanly and monitor cache hit/eviction rates.
---
# Hot Rod Client TLS, Role-Based Auth & Prometheus Metrics

## Operational Guidance
- Enforce TLS and SCRAM-SHA-512 or OAuth2/OIDC security realms on Hot Rod and REST endpoints, assigning least-privilege roles per cache.
- Scrape /metrics on the admin interface to track vendor_cache_manager_default_cache_statistics_hits, misses, and lock timeouts.
