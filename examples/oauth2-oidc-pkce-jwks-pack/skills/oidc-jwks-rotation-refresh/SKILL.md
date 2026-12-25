---
name: oidc-jwks-rotation-refresh
description: Handling JWKS key rotation smoothly with rate-limited cache refresh and revoking token families on refresh reuse.
---

# JWKS Cache Refresh-on-Unknown-kid, Refresh Token Rotation & Reuse Detection

## Rotation & Session Revocation
- Cache JWKS keys with bounded TTL and trigger a rate-limited single-flight JWKS refresh on unknown `kid` (never unthrottled per-request fetches that enable DoS against the IdP).
- Rotate refresh tokens on every use and revoke the entire token family immediately if a previously used refresh token is replayed.
