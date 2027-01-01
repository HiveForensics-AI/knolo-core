---
name: alertmanager-routing-and-inhibition
description: Eliminate alert storms during node drains or network blips.
---
# AlertmanagerConfig Routing, Grouping & Inhibition Rules

## Operational Guidance
- Group alerts by [cluster, namespace, alertname] with sensible group_wait/group_interval/repeat_interval and configure inhibit_rules so a NodeDown suppresses downstream pod/container alerts.
- Validate Alertmanager and PrometheusRule manifests with promtool check rules / amtool check-config in CI before GitOps sync.
