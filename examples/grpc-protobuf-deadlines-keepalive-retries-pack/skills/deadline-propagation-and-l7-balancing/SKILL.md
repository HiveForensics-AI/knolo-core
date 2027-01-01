---
name: deadline-propagation-and-l7-balancing
description: Stop zombie RPCs and uneven pod traffic on long-lived HTTP/2 connections.
---
# Mandatory Deadline Propagation & HTTP/2 L7 Load Balancing

## Operational Guidance
- Require every gRPC client call to attach an explicit context deadline and propagate remaining time budgets across downstream hops so timed-out requests abort immediately.
- Use L7 load balancing (Envoy/Linkerd/xDS or client-side round_robin with headless DNS) rather than L4 TCP VIPs, which pin all multiplexed HTTP/2 streams onto a single backend pod.
