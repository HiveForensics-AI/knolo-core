---
name: sre-slo-error-budget-policy
description: Defining user-centric SLIs, realistic availability/latency SLOs, and concrete ErrorBudgetBurnPolicy actions.
---

# SLI Selection, ErrorBudgetBurnPolicy & Release Freeze Governance

## Actionable Reliability Budgets
- Measure SLIs as close to the user experience as possible (edge/API good-event ratio and p99 request latency) rather than internal CPU utilization.
- Tie every SLO to a written ErrorBudgetBurnPolicy agreed between Product and Engineering: when a 30-day rolling error budget is exhausted, pause non-urgent feature launches and prioritize reliability fixes, canary coverage, and postmortem action items.
