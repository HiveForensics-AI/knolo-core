---
name: prometheus-recording-alert-rules
description: Correct rate()/irate() windows, hierarchical recording rules, and multi-window burn-rate alerting.
---

# Prometheus Recording Rules, Rate Windows & Multi-Burn SLO Alerts

## PromQL & Alerting Correctness
- Always set rate(metric[W]) window W >= 4 * scrape_interval so a single missed scrape cannot produce NaN gaps; never wrap irate() in alerts because it inspects only the last two samples.
- Follow the level:metric:operations naming convention for recording rules (e.g., job:http_requests_total:rate5m) and precompute heavy histogram_quantile aggregations across pods via sum by (le, job).
- Use multi-window multi-burn-rate SLO alerts (5m/1h at 14.4x burn for page, 30m/6h at 6x burn) with keep_firing_for and Alertmanager inhibit_rules.
