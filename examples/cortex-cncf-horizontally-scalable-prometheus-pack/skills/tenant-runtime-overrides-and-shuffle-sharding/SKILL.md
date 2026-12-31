---
name: tenant-runtime-overrides-and-shuffle-sharding
description: Enable Cortex shuffle-sharding and per-tenant runtime_config limits to isolate noisy Prometheus scrapers.
---
# Shuffle-Sharding & Dynamic Per-Tenant Limit Overrides

## Operational Guidance
- Configure tenant-scoped max_global_series_per_user, ingestion_rate, and max_query_length in runtime-config.yaml so high-cardinality explosions in one team cannot impact other tenants.
- Enable shuffle-sharding across ingesters, store-gateways, and queriers to bound blast radius per tenant cleanly.
