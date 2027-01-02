---
name: athena-workgroup-scan-caps-and-caching
description: Stop accidental full-table scans from blowing AWS Athena budgets using Workgroup BytesScannedCutoffPerQuery, query result reuse, and result-bucket expiration.
---
# Workgroup Cost Guardrails & Result Caching

## Cost Safety
- Create isolated **Athena Workgroups** per team/workload (`bi-analysts`, `etl-prod`, `ad-hoc`) with enforced `BytesScannedCutoffPerQuery` (e.g. `50 GB` for ad-hoc exploration) and `EnforceWorkGroupConfiguration: true` so one bad `SELECT *` on a 50 TB bucket fails immediately instead of costing $250.
- Enable **Athena Query Result Reuse** (`ResultReuseConfiguration`) on repetitive BI/dashboard queries (e.g. `MaxAgeInMinutes: 60`) to serve identical queries from cached S3 results at zero scan cost.
- Attach a 7–30 day S3 Lifecycle expiration rule on the Athena query-results output bucket (`s3://athena-results-*/`) so millions of old `.csv` and `.metadata` files do not accumulate permanently.
