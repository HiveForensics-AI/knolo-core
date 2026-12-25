---
name: multi-window-burn-rate-alerting
description: Replace noisy threshold pages with multi-window SLO error-budget burn-rate alerts tied to actionable runbooks.
---
# Multi-Window Multi-Burn-Rate SLO Alerts & Fatigue Reduction

## Actionable Paging
- Page on-call engineers only for user-visible symptom burn rates (e.g. 2% of 30-day error budget consumed in 1 hour with 5-minute short window confirmation), converting CPU/disk warnings into daytime tickets.
- Attach a verified runbook URL and dashboard deep-link to every paging alert, and review top-10 noisiest alerts weekly to delete or tune non-actionable pages.
