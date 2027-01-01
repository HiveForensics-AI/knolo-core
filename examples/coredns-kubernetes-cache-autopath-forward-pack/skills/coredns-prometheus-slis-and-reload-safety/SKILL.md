---
name: coredns-prometheus-slis-and-reload-safety
description: Monitor SERVFAIL spikes, cache hit ratios, and upstream latency while validating Corefile reloads.
---
# CoreDNS Metrics SLIs & Safe Config Reloads

## Operational Guidance
- Alert on coredns_dns_responses_total SERVFAIL spikes and coredns_forward_healthcheck_broken_count rather than raw QPS alone.
- Validate Corefile syntax in CI and configure PodDisruptionBudget plus podAntiAffinity across availability zones for CoreDNS Deployments.
