---
name: incremental-cursors-and-idempotent-merge-loads
description: Use dlt.sources.incremental cursors paired with merge write_disposition and primary keys for replay-safe ETL.
---
# Replay-Safe Incremental Cursors & Merge Write Dispositions

## Operational Guidance
- Bind every API/database resource to dlt.sources.incremental('updated_at', initial_value=...) with write_disposition='merge' and explicit primary_key (or merge_key) so retried or overlapping runs never create duplicate rows.
- Set row_order and lag/end_value boundaries on APIs with eventual consistency so records updated during pagination are captured cleanly on the next tick.
