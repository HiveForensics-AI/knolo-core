# CoreDNS `loop` Plugin Failures and Upstream Forwarding

CoreDNS ships with the `loop` plugin enabled by default: on startup it sends a canary query to itself and exits immediately (`FATAL: Loop (127.0.0.1:53 -> :53) detected`) if its upstream resolver loops back to CoreDNS!

## Root causes and clean resolution

- On Ubuntu/systemd nodes using `systemd-resolved`, `/etc/resolv.conf` points to `127.0.0.53` — inside the CoreDNS container's network namespace, forwarding `. /etc/resolv.conf` loops straight onto localhost or fails! Configure kubelet `--resolv-conf=/run/systemd/resolve/resolv.conf` so nodes pass real upstream resolvers rather than the loopback stub!
- Never silence a real loop by deleting the `loop` plugin without fixing the underlying resolver config — removing `loop` turns a clean crash into an infinite packet storm that pegs node CPUs at 100%!
- Inside Corefile `forward . <upstreams>`, configure `max_fails 3`, `expire 10s`, and `prefer_udp` (or `force_tcp` toward reliable resolvers) and monitor `coredns_forward_healthcheck_broken_total`.
