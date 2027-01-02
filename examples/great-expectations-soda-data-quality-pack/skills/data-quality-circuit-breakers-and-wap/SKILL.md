---
name: data-quality-circuit-breakers-and-wap
description: Stop corrupt upstream data from reaching executive dashboards or ML models using Write-Audit-Publish staging checks and quarantine tables.
---
# Write-Audit-Publish & Data Quality Circuit Breakers

## Pipeline Gating
- Implement **Write-Audit-Publish (WAP)** for critical tables: load batch outputs into a staging partition/branch, execute `sodacl` (Soda) or Great Expectations validation suites, and promote/swap into production only when all P0 assertions pass.
- Separate **blocking P0 checks** (primary-key uniqueness, non-null join keys, schema contract, zero negative amounts where impossible) from **non-blocking P1 warnings** (distribution drift, soft row-count anomalies) so noise never trains teams to ignore failures.
- Route individual malformed records to a typed `_quarantine` table (with failure reason + batch ID) when partial batch tolerance is required, alerting if quarantine ratio exceeds threshold (e.g. `> 0.5%`).
