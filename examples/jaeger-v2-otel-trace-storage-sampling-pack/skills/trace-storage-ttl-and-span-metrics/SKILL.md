---
name: trace-storage-ttl-and-span-metrics
description: Keep trace queries responsive without storing raw spans forever.
---
# Index Rollover TTL & Span Metrics (SPM) Aggregation

## Operational Guidance
- Configure automated index rollover and 7-14 day retention TTL on Jaeger OpenSearch/ClickHouse backends while deriving long-term RED rate/error/duration metrics via the spanmetrics connector.
- Limit max span attributes and event payload sizes in OTel collectors to prevent oversized trace documents from stalling storage writes.
