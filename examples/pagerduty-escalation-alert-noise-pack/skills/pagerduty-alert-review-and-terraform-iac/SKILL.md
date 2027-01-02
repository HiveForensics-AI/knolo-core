---
name: pagerduty-alert-review-and-terraform-iac
description: Keep PagerDuty noise low over time through weekly page-load reviews, Terraform-managed services/schedules, and dead-man's-switch heartbeat monitors.
---
# Continuous Alert Hygiene & IaC

## Governance
- Hold a 15-minute weekly on-call handoff reviewing every off-hours page: categorize each as *actionable*, *flapping/false-positive*, or *duplicate*, and require deleting or tuning noisy monitors before the next rotation.
- Manage PagerDuty Services, Escalation Policies, Event Orchestration rules, and Integrations declaratively via Terraform aligned with your service catalog.
- Wire a dead-man's-switch heartbeat (Healthchecks/Cronitor/Alertmanager Watchdog -> PagerDuty) so a dead Prometheus/Alertmanager cluster triggers an out-of-band page.
