---
name: watermarks-and-state-size-bounds
description: Bound RisingWave streaming join and window state using WATERMARK declarations and temporal join predicates.
---
# Event-Time Watermarks, Temporal Filters & Unbounded Join Prevention

## Bounded Streaming State
- Declare `WATERMARK FOR event_time AS event_time - INTERVAL '1 minute'` on append-only sources in `risingwave` so tumble/hop windows and interval joins evict expired state automatically instead of growing Hummock state forever.
- Prefer append-only temporal joins (`FOR SYSTEM_TIME AS OF PROCTIME()`) when enriching high-rate event streams against slowly changing dimension tables.
