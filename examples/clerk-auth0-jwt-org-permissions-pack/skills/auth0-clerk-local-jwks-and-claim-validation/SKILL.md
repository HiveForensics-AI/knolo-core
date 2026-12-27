---
name: auth0-clerk-local-jwks-and-claim-validation
description: Authenticate Clerk/Auth0 requests with zero per-request IdP round trips by verifying JWTs locally against cached JWKS with strict issuer, audience, and algorithm checks.
---
# Local JWKS Verification & Strict JWT Validation

## Auth Verification Rules
- Verify access/session JWTs **locally** in backend middleware using cached `/.well-known/jwks.json` public keys (never call `/userinfo` or the IdP Management API on every HTTP request, which adds latency and hits rate limits in `auth0` / Clerk).
- Explicitly enforce `algorithms: ['RS256']` (or `ES256`), exact `issuer`, exact `audience` (`aud`) / authorized party (`azp`), and `exp`/`nbf` with small clock-skew tolerance (`<= 30s`); never trust `jwt.decode()` without cryptographic verification.
- Configure JWKS clients with bounded cache TTL + automatic refresh on unknown `kid` (rate-limited) so seamless key rotations never cause 401 outages.
