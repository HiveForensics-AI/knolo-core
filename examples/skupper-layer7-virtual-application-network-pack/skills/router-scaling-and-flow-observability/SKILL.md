---
name: router-scaling-and-flow-observability
description: Monitor Skupper flow collector latency/errors and size skupper-router memory/CPU for high-throughput L7 streams.
---
# Router Capacity Sizing & L7 Flow Observability

## Operational Guidance
- Right-size skupper-router CPU/memory requests and PodDisruptionBudgets proportional to peak L7 throughput and concurrent HTTP/2/TCP connections across hybrid sites.
- Use Skupper network status checks and flow metrics (connection counts, byte throughput, per-link latency) to verify healthy multi-site redundancy before draining a primary site.
