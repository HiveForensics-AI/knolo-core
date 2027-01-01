---
name: traceql-query-frontend-and-overrides
description: Keep multi-hour TraceQL queries fast and prevent one noisy service from overwhelming Tempo.
---
# Query Frontend Sharding, Caching & Per-Tenant Limits

## Operational Guidance
- Put Query Frontend with Memcached/Redis result/bloom caches ahead of Queriers and tune max_bytes_per_trace and ingestion_rate_limit_bytes in overrides.
- Enable metrics-generator (service-graphs and span-metrics) remote-writing RED metrics to Prometheus/Mimir for instant latency-to-trace exemplar jumps.
