# Consecutive-Failure Circuit Breaking & Protocol Detection

## Preventing Protocol Stalls and Cascading Failures
- Annotate server-first TCP protocols (MySQL, PostgreSQL, SMTP, Redis) with `config.linkerd.io/opaque-ports` so `linkerd2-proxy` skips HTTP protocol detection and avoids 10-second handshake delays on initial connections.
- Use Linkerd's `balancer.linkerd.io/failure-accrual: consecutive` annotations (`failure-accrual-consecutive-max-failures`, `min-penalty`, `max-penalty`) to eject degraded endpoints from EWMA load balancing automatically before p99 latency spikes.
- Verify proxy readiness before application startup by enabling native Kubernetes sidecar containers (`proxy.nativeSidecar: true` on K8s 1.29+) so init containers and Jobs never race the proxy or hang after completion.\n