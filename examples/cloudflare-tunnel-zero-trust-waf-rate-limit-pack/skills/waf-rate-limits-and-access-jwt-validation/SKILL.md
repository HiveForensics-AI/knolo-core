---
name: waf-rate-limits-and-access-jwt-validation
description: Enforce defense-in-depth at both the edge and the origin application.
---
# Edge WAF Rate-Limiting & Origin Access JWT Verification

## Operational Guidance
- Verify Cf-Access-Jwt-Assertion signatures against the Cloudflare Access JWKS endpoint inside origin services rather than trusting forwarded email headers alone.
- Pair edge WAF rate-limiting on authentication/search paths with cache-key normalization to protect origin compute.
