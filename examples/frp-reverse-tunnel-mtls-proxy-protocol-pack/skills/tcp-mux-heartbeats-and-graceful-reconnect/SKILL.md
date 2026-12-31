---
name: tcp-mux-heartbeats-and-graceful-reconnect
description: Tune TCP mux keepalives, connection pooling, and frpc restart policies for unstable NAT links.
---
# TCP Mux Keepalive Tuning & Unstable NAT Link Recovery

## Operational Guidance
- Enable transport.tcpMux = true with explicit tcpMuxKeepaliveInterval (e.g., 30s) and heartbeatInterval/heartbeatTimeout aligned below aggressive corporate NAT idle timeouts.
- Set loginFailExit = false on frpc clients managed by systemd/Kubernetes so transient relay restarts or ISP drops recover automatically without crashing the client unit.
