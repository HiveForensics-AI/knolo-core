---
name: slot-contention-and-shuffle-tuning
description: Diagnose BigQuery stage slot contention, skewed keys, and excessive shuffle bytes in INFORMATION_SCHEMA.JOBS.
---
# BigQuery Slot Autoscaling, Shuffle Skew & Join Ordering

## Execution Plan Diagnostics
- Audit `INFORMATION_SCHEMA.JOBS_BY_PROJECT` for `total_slot_ms` and `shuffle_output_bytes_spilled`; filter and aggregate early before `JOIN` stages to minimize cross-worker shuffle.
- Place the largest table on the left of `INNER JOIN` and eliminate `CROSS JOIN` or skewed `NULL` join keys that stall a single reducer worker.
- Use `APPROX_COUNT_DISTINCT` or HyperLogLog sketches for high-cardinality dashboards when exact distinct counts blow up shuffle memory.
