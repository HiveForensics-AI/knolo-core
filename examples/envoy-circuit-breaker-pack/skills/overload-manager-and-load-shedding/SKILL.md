# Envoy Overload Manager and Global Load Shedding

Per-cluster circuit breakers protect individual upstreams, while the Overload Manager protects the Envoy proxy process itself from OOM kills and file-descriptor exhaustion.

## Mandatory global resource monitors

- Enable `envoy.resource_monitors.fixed_heap` with `max_heap_size_bytes` sized to ~75%–80% of the container's cgroup memory limit, paired with `envoy.resource_monitors.global_downstream_max_connections` to bound total inbound sockets.
- Attach staged overload actions:
  1. At ~80%–85% heap (`shrink_heap` / `stop_accepting_requests` / `reduce_timeouts`): tighten idle/request timeouts and shed low-priority requests cleanly with `503`.
  2. At ~90%–95% heap (`stop_accepting_connections` / `disable_http_keepalive`): stop accepting new downstream TCP sockets until memory pressure subsides rather than crashing the entire proxy with SIGKILL.

## Graceful draining during deploys

- Configure `drain_time` and `parent_shutdown_duration` aligned with Kubernetes `preStop` hooks and `terminationGracePeriodSeconds` so Envoy sends `GOAWAY` (HTTP/2) or `Connection: close` (HTTP/1.1) and finishes in-flight requests cleanly before process exit.
