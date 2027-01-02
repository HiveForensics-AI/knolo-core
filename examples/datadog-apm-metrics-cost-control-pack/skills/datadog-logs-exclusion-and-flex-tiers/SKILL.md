---
name: datadog-logs-exclusion-and-flex-tiers
description: Cut Datadog log indexing spend dramatically by converting high-volume INFO/200 logs into metrics first, sampling noisy indices, and archiving raw logs to S3.
---
# Log Pipeline Optimization & Archiving

## Log FinOps
- Always route 100% of raw logs to your own S3/GCS archive (for compliance and on-demand Rehydration), then apply **Exclusion Filters** on Datadog Indexes: retain `100%` of `status:error` / `warn`, drop healthcheck noise (`/healthz`, `ELB-HealthChecker`), and sample repetitive `INFO` / HTTP `200` access logs to `5–10%`.
- Generate **Log-Based Metrics** (counters/distributions) *before* exclusion filters run so dashboards retain 100% accurate traffic counts at a fraction of indexed log cost.
- Enforce daily index volume caps (`daily_limit`) with alerts so a runaway debug loop in one service cannot trigger a $20k surprise bill.
