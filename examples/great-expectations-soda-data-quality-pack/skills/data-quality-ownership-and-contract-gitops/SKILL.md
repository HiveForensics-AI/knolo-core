---
name: data-quality-ownership-and-contract-gitops
description: Keep data quality checks maintainable by storing SodaCL/GX suites in Git alongside pipelines and routing alerts to owning producer teams.
---
# Data Contract GitOps & Ownership

## Operational Hygiene
- Store SodaCL YAML checks and Great Expectations Expectation Suites in Git alongside the producing ETL/dbt repo so schema evolutions and their validation rules update atomically in the same PR.
- Attach explicit `owner` team tags and runbook links to every check so failures route directly to the team that can fix the upstream bug rather than dumping into an unowned general Slack channel.
- Track check pass-rate trends and mean-time-to-detect (MTTD) per domain to prioritize recurring upstream root causes.
