---
name: route-clustering-and-cardinality-control
description: Configure Beyla routes patterns and unmatch=heuristic to stop dynamic URL IDs from exploding Prometheus series.
---
# HTTP Route Clustering & Metric Cardinality Protection

## Operational Guidance
- Define explicit routes.patterns for core APIs and set routes.unmatch=heuristic (or wildcard) so paths containing UUIDs, order IDs, or hashes collapse into low-cardinality http.route templates.
- Separate metrics export (Prometheus/OTLP) from full trace export by sampling or filtering health-check routes (/healthz, /metrics) in routes.ignore_patterns.
