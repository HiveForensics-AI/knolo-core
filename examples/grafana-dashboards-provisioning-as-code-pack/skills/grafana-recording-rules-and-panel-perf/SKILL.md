---
name: grafana-recording-rules-and-panel-perf
description: Keep Grafana dashboards loading in <1 second by precomputing heavy PromQL aggregations in recording rules, using $__rate_interval, and bounding template variables.
---
# Dashboard Performance & Query Hygiene

## Panel Optimization
- Always use `$__rate_interval` inside Prometheus `rate(...)` / `increase(...)` panel queries (instead of hardcoded `[1m]`, which breaks when zoomed out to 30 days or when scrape intervals change).
- Precompute expensive fleet-wide `sum by (...) (rate(...))` and histogram `histogram_quantile` queries as **Prometheus/Mimir Recording Rules** so executive dashboards load in <500ms without crushing Queriers.
- Keep <=15–20 visible panels per dashboard (collapse deep detail panels into closed **Rows** so Grafana skips querying them until expanded) and avoid setting high-cardinality template variables to `All` by default.
