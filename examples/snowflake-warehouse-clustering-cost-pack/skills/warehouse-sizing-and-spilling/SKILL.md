---
name: warehouse-sizing-and-spilling
description: Eliminate remote disk spilling, right-size virtual warehouses, and tune auto-suspend without losing SSD cache.
---
# Virtual Warehouse Sizing, Concurrency & Local/Remote Spill Control

## Sizing & Isolation
- Separate ELT transformation, BI dashboard, and ad-hoc analyst workloads onto dedicated virtual warehouses so long-running joins do not queue interactive dashboards.
- Monitor `BYTES_SPILLED_TO_REMOTE_STORAGE` in `QUERY_HISTORY`; remote spill signals memory pressure requiring either join/projection pruning or stepping up one warehouse size.
- Set `AUTO_SUSPEND = 60` for intermittent ETL warehouses and `120-300` seconds for active BI warehouses to balance per-second credit billing against local SSD cache warmth.
