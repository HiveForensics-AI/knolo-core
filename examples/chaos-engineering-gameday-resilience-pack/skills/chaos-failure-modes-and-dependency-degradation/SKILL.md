---
name: chaos-failure-modes-and-dependency-degradation
description: Test realistic production failure modes—tail latency, partial packet loss, and unavailable soft dependencies—rather than only hard pod kills.
---
# Realistic Fault Injection & Graceful Degradation

## Fault Selection
- Prioritize slow-dependency and blackhole faults (injecting 2s latency or 20% packet drop on a downstream RPC) over simple `kill -9`, because hung sockets expose missing timeouts, thread-pool exhaustion, and retry storms.
- Verify that non-critical dependencies (recommendations, analytics, feature flag refresh) degrade gracefully to cached defaults without failing core checkout or login paths.
- Test clock skew, TLS cert expiry, and full disk conditions in staging before running live AZ evacuation drills.
