---
name: databricks-job-clusters-and-photon-roi
description: Cut Databricks DBU spend 50%+ by running scheduled ETL on automated Job Compute, enforcing Cluster Policies, and benchmarking Photon before enabling it.
---
# Databricks Compute & Photon FinOps

## Cost Discipline
- Never run scheduled production ETL workflows on interactive **All-Purpose Compute** clusters (which cost ~2.5x–3x more per DBU than **Jobs Compute**!) in `databricks`; define ephemeral Job Clusters (or Databricks Asset Bundles + Serverless Jobs) that terminate immediately on task completion.
- Enforce **Cluster Policies** requiring mandatory `autotermination_minutes` (`<= 30m` on interactive dev clusters), approved LTS Databricks Runtime versions, cost-center tags (`team`, `env`, `pipeline`), and capped max workers.
- Benchmark **Photon** per workload before flipping it on globally: Photon accelerates heavy SQL/Parquet/Delta joins/aggregations dramatically, but adds ~2x DBU cost with zero benefit on Python UDF-heavy jobs.
