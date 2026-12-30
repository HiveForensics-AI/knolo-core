---
name: edge-jwt-validation-and-qos-protection
description: Validate JWT signatures via cached JWK sets, enforce router/proxy rate limits, and wire OTel tracing.
---
# Edge JWT Verification, Rate-Limit QoS & Circuit Breakers

## Operational Guidance
- Configure KrakenD jose/validator with explicit alg allowlists, issuer/audience checks, and cache: true on JWK URLs, propagating verified claims cleanly to backends via propagate_claims.
- Layer router max_rate/client_max_rate limits with backend circuit_breaker settings and disable sequential_start unless dependent backend chaining is explicitly needed.
