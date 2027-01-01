---
name: ingressroute-middlewares-and-headers
description: Compose rate limits, forward-auth, and circuit breakers declaratively.
---
# Ordered Middleware Chains & Security Header Enforcement

## Operational Guidance
- Chain Traefik Middlewares explicitly on IngressRoute CRDs (rateLimit -> forwardAuth -> stripPrefix -> headers) and enforce AllowCrossNamespace: false unless explicitly needed.
- Set trustedIPs strictly to upstream load-balancer CIDRs so clients cannot spoof X-Forwarded-For headers past IPAllowList or RateLimit.
