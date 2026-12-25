---
name: prometheus-cardinality-relabel
description: Enforcing CardinalityBudget limits with sample_limit, metric_relabel_configs, and native histograms in Prometheus.
---

# Prometheus CardinalityBudget & Metric Relabeling

## Controlling Time-Series Explosion
- Never put unbounded identifiers (user_id, trace_id, email, raw URL paths, ephemeral ports) in Prometheus labels; every unique label set creates an in-memory head series that consumes RAM until compaction.
- Enforce a per-scrape CardinalityBudget using sample_limit, target_limit, label_limit, and label_value_length_limit in scrape configs so a buggy release fails its own scrape instead of OOM-killing Prometheus.
- Drop noisy debug/bucket series at ingestion with metric_relabel_configs (action: drop) and prefer Native Histograms when supported.
