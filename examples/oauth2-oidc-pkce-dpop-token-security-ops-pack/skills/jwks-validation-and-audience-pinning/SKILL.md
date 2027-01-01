---
name: jwks-validation-and-audience-pinning
description: Stop algorithm-confusion attacks and JWKS cache-busting DoS.
---
# Strict iss/aud/alg JWT Verification & Rate-Limited JWKS Refresh

## Operational Guidance
- Validate JWT iss, aud, exp, nbf, and an explicit asymmetric algorithm allowlist (RS256/ES256/EdDSA—never alg:none or HS256 fallback) on every API server.
- Cache JWKS keys with a cooldown on unknown kid misses so random forged headers cannot hammer the identity provider.
