---
name: alloydb-columnar-engine-and-htap
description: Accelerate analytical PostgreSQL queries on Google Cloud AlloyDB without starving OLTP RAM by sizing google_columnar_engine.memory_size_in_mb deliberately.
---
# AlloyDB Columnar Engine & HTAP Hygiene

## Memory & Plan Tuning
- Enable `google_columnar_engine.enabled = on` selectively on dedicated **Read Pool** instances (rather than the write primary when OLTP buffer-cache hit ratio is tight) in `alloydb`, sizing `google_columnar_engine.memory_size_in_mb` <= 30% of instance RAM.
- Pin mission-critical analytical columns explicitly with `google_columnar_engine_add(...)` alongside auto-columnarization and confirm `Custom Scan (columnar scan)` appears in `EXPLAIN (ANALYZE)`.
- Avoid columnarizing high-churn tiny tables that constantly invalidate columnar units.
