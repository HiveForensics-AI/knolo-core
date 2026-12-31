---
name: alloy-clustering-and-scrape-sharding
description: Enable Grafana Alloy built-in clustering to shard Prometheus ServiceMonitors cleanly across StatefulSet replicas.
---
# Native Alloy Clustering & Deterministic Scrape Sharding

## Operational Guidance
- Run Grafana Alloy in clustering mode (--cluster.enabled) with headless Kubernetes Service discovery so prometheus.scrape targets shard automatically without duplicating metrics across replicas.
- Validate configuration graphs with alloy fmt and alloy validate in CI before applying ConfigMap updates so syntax or cycle errors never break telemetry ingestion.
