---
name: neon-autosuspend-and-autoscaling-cu
description: Balance serverless cost savings against cold-start latency in Neon Postgres by tuning autosuspend delays and min/max Compute Units (CU) per environment.
---
# Neon Compute Autoscaling & Scale-to-Zero

## Performance & Cost Rules
- Keep **scale-to-zero (`suspend_timeout_seconds`)** enabled on `dev`, `preview`, and `staging` branches in `neon-postgres` to slash idle bills, while disabling autosuspend (`suspend_timeout_seconds: 0`, or keeping >=15–30 min timeout + warm `min_cu >= 0.5–1`) on latency-critical production APIs so users never hit ~500ms–1s wake-up spikes and cold `shared_buffers`.
- Set sensible `min_cu` and `max_cu` bounds (remember `1 CU = 4 GB RAM`; working set and active indexes should fit in `min_cu` RAM for consistent P99 latency).
- Monitor `active_time`, `compute_time`, and `cache_hit_ratio` via Neon's Prometheus/OTel metrics integration.
