---
name: priority-tiered-sink-routing
description: Route Falco runtime alerts through Falcosidekick by minimumPriority so only Critical/Error events page on-call.
---
# Priority-Tiered Routing & Alert-Fatigue Prevention

## Operational Guidance
- Configure Falcosidekick output minimumPriority per sink: send Warning/Notice events to Loki, OpenSearch, or ClickHouse for audit search, send Error events to Slack security channels, and restrict PagerDuty/Opsgenie paging strictly to Critical/Emergency alerts.
- Enable customfields (cluster, env, region) globally in Falcosidekick so multi-cluster runtime security alerts arrive in SIEMs with unambiguous blast-radius context.
