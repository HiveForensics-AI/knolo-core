---
name: feast-point-in-time-joins-and-ttl
description: Eliminate future data leakage in ML training datasets using Feast get_historical_features point-in-time joins, strict event_timestamp semantics, and bounded TTLs.
---
# Feast Point-in-Time Correctness & Leakage Defense

## Training Integrity
- Always generate training sets via `store.get_historical_features(entity_df, features)` in `feast` so every training label joins strictly to feature values with `feature.event_timestamp <= entity.event_timestamp` (never future rows).
- Set realistic bounded `ttl` values on every `FeatureView` (e.g. `timedelta(days=7)` or `timedelta(hours=24)`) so stale features never silently match months-old records and historical join scans stay fast.
- Include a monotonic `created_timestamp` column on offline sources whenever late-arriving corrections exist so Feast breaks ties deterministically.
