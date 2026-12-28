---
name: alias-deduplication-and-priority
description: Prevent alert storms by assigning deterministic Opsgenie aliases and auto-closing resolved alerts.
---
# Opsgenie Alert Alias Deduplication, Priority Mapping & Auto-Close

## Signal-Over-Noise Paging
- Set a deterministic `alias` (e.g. `service:alertname:cluster`) on every `opsgenie` alert payload so repeated firing evaluations increment the alert `count` instead of creating 50 duplicate pages.
- Wire recovery webhooks (`resolved` -> Close Alert by alias) and map `P1`/`P2` strictly to immediate SMS/voice notifications while routing `P3`–`P5` to Slack/email tickets.
