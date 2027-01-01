---
name: coredns-cache-prefetch-and-ready-probes
description: Keep cluster DNS resilient during sudden deployment scale-ups.
---
# CoreDNS Negative Caching, Prefetch & Horizontal Autoscaling

## Operational Guidance
- Enable CoreDNS cache 30 with success/denial sizing and prefetch 10 60s 10% so hot service records refresh proactively before TTL expiry.
- Keep CoreDNS pods anti-affiliated across AZs with PodDisruptionBudget and alert on coredns_dns_responses_total SERVFAIL spikes.
