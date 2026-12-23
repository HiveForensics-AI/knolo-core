# CoreDNS Caching, Negative Caching, and Cluster Scaling

Running only 2 default CoreDNS replicas for a 100-node cluster turns DNS into a single cluster-wide bottleneck during rollouts or cache invalidation storms.

## Corefile and operational tuning

- Keep `cache 30` (or `cache { success 9984 30; denial 9984 5; prefetch 10 60s 10% }`): enabling `prefetch` refreshes hot service records asynchronously before expiry, while capping `denial` TTL (`5s`–`15s`) prevents newly created Services from staying stuck as `NXDOMAIN` for minutes!
- Keep `ready` plugin enabled (`:8181/ready`) for Kubernetes readiness probes and `lameduck 5s` inside `health` so rolling CoreDNS updates drain in-flight UDP/TCP queries cleanly before pod termination.
- Scale CoreDNS proportionally to node count and QPS (`cluster-proportional-autoscaler` or HPA on CPU/QPS) with `podAntiAffinity` across availability zones, and monitor `coredns_dns_responses_total{rcode="SERVFAIL"}` and p99 `coredns_dns_request_duration_seconds`.
