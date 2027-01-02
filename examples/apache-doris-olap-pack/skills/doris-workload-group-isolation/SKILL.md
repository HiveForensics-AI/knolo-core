# Apache Doris Workload Groups & Spill-to-Disk Stability

## Operational Rules
- Separate interactive BI dashboards from ad-hoc ETL exports using dedicated Workload Groups with hard CPU shares (`cpu_share` / `cpu_hard_limit`) and memory caps (`memory_limit`).
- Enable query spill-to-disk (`enable_spill = true`) on dedicated fast SSD scratch directories for heavy aggregation and join groups so memory spikes degrade gracefully instead of failing with OOM.
- Bind service accounts to default Workload Groups via `SET PROPERTY FOR <user> 'default_workload_group'` so uncategorized queries cannot starve SLA-bound tenants.
- Enforce `query_timeout` and `max_concurrency` queue limits per group to shed runaway scans early.

## Verification Checklist
- Confirm `SELECT * FROM information_schema.workload_groups` reflects intended memory and concurrency quotas.
- Verify heavy batch exports do not elevate p99 latency on the interactive dashboard Workload Group.\n