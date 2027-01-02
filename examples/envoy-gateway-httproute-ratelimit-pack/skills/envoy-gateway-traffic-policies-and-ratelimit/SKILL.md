---
name: envoy-gateway-traffic-policies-and-ratelimit
description: Harden microservices behind Envoy Gateway with declarative BackendTrafficPolicy retries, circuit breakers, and Redis-backed Global Rate Limiting.
---
# Traffic Resilience & Global Rate Limits

## Policy Configuration
- Attach `BackendTrafficPolicy` CRDs to configure explicit `timeout` (`http.requestTimeout`), `retry` (strictly on idempotent methods with `retryOn: [5xx, reset, connect-failure]` and retry budgets), and `circuitBreaker` (`maxConnections`, `maxPendingRequests`).
- Use Envoy Gateway **Global Rate Limiting** backed by Redis (`rateLimit.type: Global`) keyed on authenticated JWT claims (`x-user-id` / `org-id`) or client IP rather than per-pod `Local` rate limits on multi-replica gateways.
- Configure `SecurityPolicy` CRDs cleanly for JWT validation, OIDC login, CORS allowlists, and `extAuth` gRPC authorization.
