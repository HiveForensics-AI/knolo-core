---
name: upstream-tls-validation-and-circuit-breakers
description: Enforce upstream CA verification, retry budgets, and per-route Envoy circuit breakers in Contour.
---
# Upstream TLS Validation & Per-Route Circuit-Breaker Policies

## Operational Guidance
- Specify validation.caSecret and validation.subjectName on HTTPS backend services inside HTTPProxy so Envoy verifies upstream identity rather than accepting arbitrary self-signed certificates.
- Configure conservative retryPolicy.retryOn (5xx,reset,connect-failure) only on idempotent routes and cap maxRetries and perTryTimeout so downstream latency spikes do not amplify request storms.
