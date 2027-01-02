---
name: thanos-mimir-dedup-and-external-labels
description: Guarantee accurate global PromQL queries across HA Prometheus pairs in Thanos/Mimir using unique cluster+replica external_labels and tenant series caps.
---
# Thanos / Mimir Deduplication & Cardinality Limits

## Multi-Cluster Invariants
- Assign every Prometheus instance globally unique `external_labels` (`cluster`, `region`, `prometheus_replica`) and configure `thanos` Querier `--query.replica-label=prometheus_replica` (or Mimir `ha_tracker`) so HA Prometheus pairs deduplicate cleanly without double-counting rates.
- Enforce per-tenant `max_global_series_per_user`, `ingestion_rate`, and `max_label_names_per_series` limits in Mimir (or Receive limits in Thanos) so one noisy microservice cannot OOM ingesters across all teams.
- Keep Prometheus local TSDB block duration fixed at `2h` (`--storage.tsdb.min-block-duration=2h --storage.tsdb.max-block-duration=2h`) when using Thanos Sidecar so local compaction never races with Sidecar uploads.
