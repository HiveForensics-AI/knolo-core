---
name: schedules-overrides-and-maintenance
description: Eliminate unrouted alert gaps with multi-tier escalation fallbacks and time-boxed maintenance suppression.
---
# On-Call Schedule Handoffs, Escalation Fallbacks & Maintenance Policies

## Unbreakable Escalation Paths
- Configure every team Escalation Policy with primary on-call (0 min), secondary backup (5-10 min), and engineering manager fallback (20 min) so unacknowledged P1 alerts never drop silently.
- Use scheduled, time-boxed Alert Policies / Maintenance windows for planned upgrades instead of manually disabling integrations (which risk staying muted afterward).
