---
name: pagerduty-escalation-policies-and-rotations
description: Guarantee no critical PagerDuty incident goes unacknowledged using Primary->Secondary->Manager escalation policies and scripted maintenance windows.
---
# Escalation Policies & Sustainable On-Call

## Operational Discipline
- Configure every Tier-1 service Escalation Policy with at least two layers (Primary on-call -> Secondary backup after `10–15m` -> Engineering Manager after `15m`) with repeat enabled so no critical page drops into a void.
- Never page a single individual user directly in an Escalation Policy—always target **Schedules** so overrides and PTO handoffs work seamlessly.
- Automate PagerDuty **Maintenance Windows** from Terraform/deploy scripts for planned disruptive restarts so maintenance noise never erodes alert trust.
