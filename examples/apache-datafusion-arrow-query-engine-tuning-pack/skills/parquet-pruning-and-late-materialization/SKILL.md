---
name: parquet-pruning-and-late-materialization
description: Enable DataFusion Parquet page index pruning, pushdown filters, and row-group sorting for sub-second analytics.
---
# Parquet Pruning, Pushdown Filters & Late Materialization

## Operational Guidance
- Set datafusion.execution.parquet.pushdown_filters=true, reorder_filters=true, and enable_page_index=true so selective predicates prune entire row groups and pages before decoding wide string columns.
- Write Parquet files with 64-256 MB row groups sorted by primary filter keys (tenant_id, event_date) and bloom filters on high-cardinality point-lookup columns.
