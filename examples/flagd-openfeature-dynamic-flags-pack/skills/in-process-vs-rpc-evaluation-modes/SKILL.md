---
name: in-process-vs-rpc-evaluation-modes
description: Choose flagd in-process gRPC sync for ultra-low-latency hot paths and sidecar RPC for polyglot uniformity.
---
# In-Process Sync vs Sidecar RPC Architecture Selection

## Operational Guidance
- Use OpenFeature flagd in-process evaluation mode (streaming flag definitions from flagd sync service into local SDK memory) on latency-critical hot loops so flag checks execute in nanoseconds with zero network hop per request.
- Use flagd sidecar RPC mode when standardizing evaluation semantics across smaller polyglot services, keeping sidecar memory bounds tight and always coding safe static fallback defaults in every SDK call.
