---
name: dynamodb-gsi-backpressure-and-projections
description: Prevent an under-provisioned DynamoDB GSI from stalling base-table writes by aligning GSI capacity, using sparse indexes, and narrowing projected attributes.
---
# GSI Capacity, Projections & Sparse Indexes

## Index Hygiene
- Always provision or auto-scale Global Secondary Indexes (GSIs) at or above base-table write throughput (or use On-Demand mode)—when a GSI throttles, backpressure stalls **all writes to the base table**.
- Project only required attributes (`INCLUDE` or `KEYS_ONLY` instead of `ALL`) to cut GSI storage and WCU duplication costs, and leverage **sparse GSIs** (only populate the GSI key attribute on active/pending items) to keep index size tiny.
- Remember GSI reads are strictly **eventually consistent**; never rely on a GSI for immediate read-after-write authorization checks.
