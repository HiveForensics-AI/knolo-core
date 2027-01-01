---
name: backend-traffic-policy-and-rate-limits
description: Enforce consistent resilience and global/local rate limiting at the Envoy edge.
---
# BackendTrafficPolicy Circuit Breakers, Retries & Rate Limits

## Operational Guidance
- Attach BackendTrafficPolicy CRDs defining conservative retryOn policies (idempotent 502/503/reset only), outlier detection, and circuitBreaker maxConnections/maxPendingRequests.
- Configure Envoy Gateway local or Redis-backed global RateLimit rules keyed on client IP, JWT claim, or API header.
