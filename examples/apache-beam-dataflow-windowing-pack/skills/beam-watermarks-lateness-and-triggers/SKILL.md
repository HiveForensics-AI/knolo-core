---
name: beam-watermarks-lateness-and-triggers
description: Avoid unbounded state growth and double-counted aggregates in Apache Beam / Cloud Dataflow by bounding allowed lateness and matching accumulation modes to sinks.
---
# Apache Beam Event-Time Windowing & Lateness

## Streaming Semantics
- Always bound `withAllowedLateness(...)` explicitly on event-time windows in `dataflow` / Apache Beam so expired window state is garbage-collected instead of growing unboundedly in persistent state.
- Match trigger accumulation mode to the downstream sink: use `DISCARDING_FIRED_PANES` for additive sinks (increment counters, append logs) and `ACCUMULATING_FIRED_PANES` strictly for idempotent upsert/overwrite sinks.
- Monitor `data_watermark_age` and `system_lag` in Cloud Dataflow—a stalled watermark usually signals one idle/skewed source partition holding back all downstream window firings.
