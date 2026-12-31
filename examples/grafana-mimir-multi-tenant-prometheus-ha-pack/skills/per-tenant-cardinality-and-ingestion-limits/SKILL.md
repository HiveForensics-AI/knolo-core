---
name: per-tenant-cardinality-and-ingestion-limits
description: Enforce per-tenant active series, sample rate, and query split limits via Mimir runtime overrides.
---
# Per-Tenant Cardinality Caps & Runtime Override Hygiene

## Operational Guidance
- Set sensible defaults for max_global_series_per_user, ingestion_rate, and max_label_names_per_series, tuning individual noisy tenants dynamically through Mimir's runtime_config file without restarting pods.
- Enable distributor HA tracker (accept_ha_samples=true) with matching cluster and __replica__ labels so dual Prometheus/Alloy scrapers deduplicate cleanly without doubling active series.
