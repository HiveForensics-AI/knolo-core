---
name: external-dns-ttl-and-api-throttling
description: Prevent Route53/Cloudflare API throttling in large Kubernetes clusters by tuning ExternalDNS --interval, --min-event-sync-interval, and batch sizes.
---
# Rate Limits & Failover TTLs

## Operations
- Tune `--interval=5m` paired with `--events` + `--min-event-sync-interval=30s` and `--aws-batch-change-size=1000` so frequent pod/Ingress churn does not hit AWS Route53 `5 req/sec` or Cloudflare API rate limits.
- Set realistic DNS TTLs via `external-dns.alpha.kubernetes.io/ttl: "60"`–`"300"` on dynamic ingress endpoints so failovers converge quickly without hammering resolvers.
- Scrape ExternalDNS `/metrics` (`external_dns_registry_errors_total`, `external_dns_source_errors_total`) and alert on sustained sync failures.
