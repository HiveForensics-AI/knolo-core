---
name: oidc-jwt-alg-aud-validation
description: Preventing alg=none and HS256/RS256 key-confusion attacks by pinning asymmetric algorithms, iss, aud, and short exp.
---

# OIDC JWT Algorithm Allowlist, iss/aud Verification & Clock Skew Bounds

## Token Verification Rules
- Never trust the untrusted JWT header `alg` to pick verification mode: pin an explicit asymmetric algorithm allowlist (`RS256`, `ES256`, `EdDSA`), reject `alg=none`, and strictly verify `iss`, `aud`, `exp`, `nbf`, and `azp` with bounded clock skew (<= 60s).
- Never accept an OIDC ID Token as an API bearer access token, and enforce Sender-Constrained tokens (DPoP or mTLS) for high-value scopes.
